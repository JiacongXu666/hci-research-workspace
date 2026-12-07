"""The Run object: registers an experiment, streams metrics, finishes it."""
from __future__ import annotations

import atexit
import json
import math
import queue
import sys
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional
from urllib.parse import quote

from . import settings
from .client import Client, Error, Unreachable
from .environment import capture

_BATCH = 500
_FLUSH_EVERY = 1.0  # seconds

DECISION_KINDS = ("kept", "merged", "changed", "dropped")


def _say(msg: str, quiet: bool = False) -> None:
    if not quiet:
        print(f"rw: {msg}", file=sys.stderr, flush=True)


def _warn(msg: str) -> None:
    print(f"rw: warning: {msg}", file=sys.stderr, flush=True)


def _flatten(data: Dict[str, Any], prefix: str = "") -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for k, v in data.items():
        key = f"{prefix}{k}"
        if isinstance(v, dict):
            out.update(_flatten(v, key + "/"))
        else:
            out[key] = v
    return out


def _to_number(v: Any) -> Optional[float]:
    """Accepts Python numbers, numpy scalars and 0-d torch tensors."""
    if isinstance(v, bool):
        return float(v)
    item = getattr(v, "item", None)
    if callable(item):
        try:
            v = item()
        except Exception:
            return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


class Run:
    """One experiment's run. Create it with ``rw.init(...)``."""

    def __init__(
        self,
        *,
        client: Client,
        experiment: Optional[dict],
        project: str,
        project_id: Optional[str] = None,
        offline_path: Optional[Path] = None,
        quiet: bool = False,
    ):
        self._client = client
        self._experiment = experiment or {}
        #: Project name as given to rw.init(); the server's id is used in URLs.
        self.project = project
        self.project_id: str = project_id or project
        self.id: Optional[str] = self._experiment.get("id")
        self.name: Optional[str] = self._experiment.get("name")
        self._offline_path = offline_path
        self._quiet = quiet
        self._step = int((self._experiment.get("run") or {}).get("lastStep") or 0)
        self._queue: "queue.Queue[dict]" = queue.Queue()
        self._stop = threading.Event()
        self._lock = threading.Lock()
        self._finished = False
        self._warned: set = set()
        self.summary: Dict[str, float] = {}
        self._thread = threading.Thread(target=self._worker, name="rw-uploader", daemon=True)
        self._thread.start()

    # ------------------------------------------------------------ public

    @property
    def offline(self) -> bool:
        return self._offline_path is not None and self.id is None

    @property
    def url(self) -> Optional[str]:
        return f"{self._client.host}/#/p/{self.project_id}/experiments/{self.id}" if self.id else None

    def _path(self, suffix: str = "") -> str:
        return f"/projects/{quote(self.project_id, safe='')}/experiments/{quote(str(self.id), safe='')}{suffix}"

    @property
    def step(self) -> int:
        return self._step

    def log(self, data: Dict[str, Any], step: Optional[int] = None) -> None:
        """Log a dict of scalar metrics, e.g. ``run.log({"train/loss": loss}, step=step)``.

        Nested dicts are flattened with "/" ({"val": {"fvd": 1}} -> "val/fvd").
        Without ``step`` each call advances the step by one.
        """
        if self._finished:
            raise Error("This run has finished. Call rw.init() to start a new one.")
        if not isinstance(data, dict):
            raise Error("rw.log() takes a dict, e.g. rw.log({'train/loss': 0.12}).")
        with self._lock:
            self._step = int(step) if step is not None else self._step + 1
            values = {}
            for key, raw in _flatten(data).items():
                num = _to_number(raw)
                if num is None:
                    if key not in self._warned:
                        self._warned.add(key)
                        _warn(f'"{key}" is not a finite number ({type(raw).__name__}); it is skipped.')
                    continue
                values[key] = num
            if not values:
                return
            self.summary.update(values)
            self._queue.put({"step": self._step, "t": int(time.time() * 1000), "values": values})

    def finish(
        self,
        results: Optional[str] = None,
        decision: Optional[str] = None,
        decision_kind: str = "kept",
        *,
        status: str = "finished",
    ) -> None:
        """Mark the training run as done.

        The experiment itself stays *Ongoing*: a finished run is not yet a decision.
        It becomes *Completed* (or *Archived* when dropped) once a decision is
        recorded, either here or later with "Record decision" on the experiment page.

        ``results``: one line for the experiment page, e.g. "FVD 355; steadier on fast motion".
        ``decision`` + ``decision_kind`` ("kept", "merged", "changed", "dropped") record why
        the team kept or dropped the idea; it shows up on the Timeline's decision notes.
        """
        if self._finished:
            return
        if decision is not None and decision_kind not in DECISION_KINDS:
            raise Error(f"decision_kind must be one of {', '.join(DECISION_KINDS)}.")
        self._finished = True
        self._stop.set()
        self._thread.join(timeout=30)
        self._drain()
        payload: Dict[str, Any] = {"status": status, "summary": self.summary}
        if results:
            payload["results"] = results
        if decision:
            payload["decision"] = {"kind": decision_kind, "text": decision}
        if self.offline:
            self._append_offline({"type": "finish", "payload": payload})
            _say(f"Run saved offline. Upload it with `rw sync` ({self._offline_path}).", self._quiet)
            return
        try:
            self._client.post(self._path("/finish"), payload)
            verb = "crashed" if status == "crashed" else "finished"
            _say(f"{self.id} {verb} at step {self._step:,} → {self.url}", self._quiet)
        except Unreachable:
            self._append_offline({"type": "finish", "payload": payload})
            _warn(f"Server unreachable; saved the finish to {self._offline_path}. Run `rw sync` later.")
        except Error as e:
            _warn(f"Could not finish {self.id}: {e}")

    # ----------------------------------------------------------- internals

    def _worker(self) -> None:
        while not self._stop.is_set():
            self._stop.wait(_FLUSH_EVERY)
            self._drain()

    def _drain(self) -> None:
        batch = []
        while True:
            try:
                batch.append(self._queue.get_nowait())
            except queue.Empty:
                break
            if len(batch) >= _BATCH:
                self._send(batch)
                batch = []
        if batch:
            self._send(batch)

    def _send(self, points: Iterable[dict]) -> None:
        points = list(points)
        if self.offline:
            self._append_offline({"type": "metrics", "points": points})
            return
        for attempt in range(3):
            try:
                self._client.post(self._path("/metrics"), {"points": points})
                return
            except Unreachable:
                time.sleep(0.5 * (attempt + 1))
            except Error as e:
                if "metrics" not in self._warned:
                    self._warned.add("metrics")
                    _warn(f"Metrics were rejected: {e}")
                return
        # Server went away mid-run: keep the points so nothing is lost.
        if self._offline_path is None:
            self._offline_path = _new_offline_file()
            self._append_offline({"type": "attach", "id": self.id, "project": self.project_id, "host": self._client.host})
            _warn(f"Server unreachable; buffering metrics in {self._offline_path}. Run `rw sync` later.")
        self._append_offline({"type": "metrics", "points": points})

    def _append_offline(self, record: dict) -> None:
        assert self._offline_path is not None
        with self._offline_path.open("a") as f:
            f.write(json.dumps(record) + "\n")


# --------------------------------------------------------------- helpers


def _new_offline_file() -> Path:
    d = settings.offline_dir()
    d.mkdir(parents=True, exist_ok=True)
    return d / f"run-{time.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}.jsonl"


_current: Optional[Run] = None
_crashed = False


def current() -> Optional[Run]:
    return _current


def _install_exit_hooks() -> None:
    previous = sys.excepthook

    def hook(exc_type, exc, tb):
        global _crashed
        _crashed = True
        previous(exc_type, exc, tb)

    sys.excepthook = hook

    @atexit.register
    def _finish_on_exit() -> None:
        if _current is not None and not _current._finished:
            _current.finish(status="crashed" if _crashed else "finished")


_install_exit_hooks()


def _project_path(project: str) -> str:
    return f"/projects/{quote(project, safe='')}"


def init(
    project: str,
    name: Optional[str] = None,
    *,
    follows: Optional[str] = None,
    datasets: Optional[Iterable[str]] = None,
    motivation: Optional[str] = None,
    tags: Optional[Iterable[str]] = None,
    config: Optional[Dict[str, Any]] = None,
    total_steps: Optional[int] = None,
    id: Optional[str] = None,
    resume: bool = False,
    create_project: bool = False,
    host: Optional[str] = None,
    api_key: Optional[str] = None,
    mode: str = "online",
    quiet: bool = False,
) -> Run:
    """Register an experiment in a project and start a run.

    ``project`` is the project's name (or id) as shown in the web app. An
    unknown name is an error with a suggestion, so a typo never creates a
    stray project. To start a new project, run ``rw project create NAME``,
    call ``rw.create_project(NAME)``, or pass ``create_project=True``.

    Lineage and context written here appear in the web app without any clicks:
    ``follows`` puts it on the timeline under its parent, ``datasets`` links it
    to the Datasets section, ``motivation`` answers "why was this run?".

    To keep logging to an existing experiment: ``rw.init(project, id="Exp-06", resume=True)``.
    ``mode="offline"`` writes everything to disk for a later ``rw sync``.
    """
    global _current, _crashed
    if _current is not None and not _current._finished:
        _current.finish()
    _crashed = False

    if mode not in ("online", "offline"):
        raise Error('mode must be "online" or "offline".')
    if not project or not str(project).strip():
        raise Error('Name the project, e.g. rw.init("FlickerFree", name=...).')
    client = Client(settings.resolve_host(host), settings.resolve_key(api_key))
    if not client.api_key:
        raise Error('No API key. Run `rw login` (key is under "API key & SDK" in the web app) or set RW_API_KEY.')

    env = capture()
    payload: Dict[str, Any] = {
        "name": name,
        "follows": follows,
        "datasets": list(datasets or []),
        "motivation": motivation,
        "tags": list(tags or []),
        "config": dict(config or {}),
        "total_steps": total_steps,
        "create_project": create_project,
        **env,
    }

    if resume and not id:
        raise Error("resume=True needs the experiment id, e.g. rw.init(project, id='Exp-06', resume=True).")
    if not resume and not name:
        raise Error('Give the experiment a name, e.g. rw.init("FlickerFree", name="Follow-up experiment").')

    if mode == "online":
        try:
            if resume:
                out = client.post(f"{_project_path(project)}/experiments/{quote(id, safe='')}/resume")
                warnings: List[str] = []
            else:
                out = client.post(f"{_project_path(project)}/experiments", payload)
                warnings = out.get("warnings", [])
            exp, proj = out["experiment"], out["project"]
            _current = Run(client=client, experiment=exp, project=proj["name"], project_id=proj["id"], quiet=quiet)
            for w in warnings:
                _warn(w)
            verb = "Resuming" if resume else "Logging"
            _say(f"{verb} {exp['id']} · {exp['name']} in {proj['name']} → {_current.url}", quiet)
            if not resume and not motivation:
                _say(f"Add the motivation later on the experiment page: {_current.url}", quiet)
            return _current
        except Unreachable as e:
            _warn(f"{e} Switching to offline mode.")

    path = _new_offline_file()
    first = {"type": "attach", "id": id} if resume else {"type": "init", "payload": payload}
    first.update(host=client.host, project=project)
    with path.open("w") as f:
        f.write(json.dumps(first) + "\n")
    _current = Run(client=client, experiment=None, project=project, offline_path=path, quiet=quiet)
    _say(f"Logging offline to {path}. Upload with `rw sync`.", quiet)
    return _current


def log(data: Dict[str, Any], step: Optional[int] = None) -> None:
    if _current is None:
        raise Error("Call rw.init(...) before rw.log().")
    _current.log(data, step=step)


def finish(results: Optional[str] = None, decision: Optional[str] = None, decision_kind: str = "kept") -> None:
    if _current is not None:
        _current.finish(results=results, decision=decision, decision_kind=decision_kind)


def create_project(
    name: str,
    *,
    goal: Optional[str] = None,
    members: Optional[Iterable[str]] = None,
    host: Optional[str] = None,
    api_key: Optional[str] = None,
) -> dict:
    """Create a project with you as its lead. Fails if the name is taken.

    ``members``: lab member ids to invite as contributors (optional).
    Returns ``{"id": ..., "name": ...}``.
    """
    client = Client(settings.resolve_host(host), settings.resolve_key(api_key))
    if not client.api_key:
        raise Error("No API key. Run `rw login` first.")
    out = client.post("/projects", {"name": name, "goal": goal or "", "members": list(members or [])})
    project = out["project"]
    _say(f"Created project {project['name']} → {client.host}/#/p/{project['id']}")
    return project


def register_dataset(
    name: str,
    *,
    project: Optional[str] = None,
    location: Optional[str] = None,
    description: Optional[str] = None,
    size: Optional[str] = None,
    host: Optional[str] = None,
    api_key: Optional[str] = None,
) -> dict:
    """Add a dataset to a project (or return it if it already exists).

    ``project`` defaults to the project of the current run.
    """
    label = project
    if project is None:
        if _current is None:
            raise Error('Say which project the dataset belongs to: rw.register_dataset(name, project="FlickerFree").')
        project, label = _current.project_id, _current.project
    client = Client(settings.resolve_host(host), settings.resolve_key(api_key))
    out = client.post(
        f"{_project_path(project)}/datasets",
        {"name": name, "location": location, "description": description, "size": size},
    )
    if not out.get("existed"):
        _say(f"Registered dataset {out['dataset']['name']} in {label}.")
    return out["dataset"]


def sync(path: Path, quiet: bool = False) -> Optional[str]:
    """Upload one offline run file. Returns the experiment id."""
    records = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    if not records:
        return None
    head = records[0]
    client = Client(settings.resolve_host(head.get("host")), settings.resolve_key())
    project = head.get("project") or head.get("payload", {}).get("project") or "FlickerFree"
    if head["type"] == "init":
        out = client.post(f"{_project_path(project)}/experiments", head["payload"])
        exp_id, project_id = out["experiment"]["id"], out["project"]["id"]
        for w in out.get("warnings", []):
            _warn(w)
    else:
        exp_id = head["id"]
        project_id = client.post(f"{_project_path(project)}/experiments/{quote(exp_id, safe='')}/resume")["project"]["id"]
    base = f"{_project_path(project_id)}/experiments/{quote(exp_id, safe='')}"
    for rec in records[1:]:
        if rec["type"] == "metrics":
            for i in range(0, len(rec["points"]), _BATCH):
                client.post(f"{base}/metrics", {"points": rec["points"][i : i + _BATCH]})
        elif rec["type"] == "finish":
            client.post(f"{base}/finish", rec["payload"])
    path.rename(path.with_suffix(".synced"))
    _say(f"Synced {path.name} → {client.host}/#/p/{project_id}/experiments/{exp_id}", quiet)
    return exp_id
