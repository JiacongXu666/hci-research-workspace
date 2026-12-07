# research-workspace (Python SDK)

Log experiments, their lineage and their training curves to the Research
Workspace straight from your training code. Standard library only (Python 3.8+).

```bash
pip install ./sdk
rw login <your API key> --host http://localhost:5176   # key: "API key & SDK" page in the web app
```

```python
import research_workspace as rw

run = rw.init(
    "FlickerFree",
    name="Follow-up experiment",
    follows="Exp-05",                 # parent experiment → its branch on the Timeline
    datasets=["DAVIS-2017"],          # dataset name or id
    motivation="Check whether the earlier result holds on a different dataset.",
    tags=["follow-up"],
    config={"lr": 1e-4, "frames": 32},
    total_steps=40_000,               # optional: shows a progress bar
)
for step, batch in enumerate(loader):
    loss = train_step(batch)
    run.log({"train/loss": loss}, step=step)
    if step % 2500 == 0:
        run.log({"val": {"fvd": fvd, "flicker": flicker}}, step=step)   # nested → "val/fvd"

run.finish(
    results="FVD 355; steadier on fast motion",
    decision="Kept: smoother on fast motion.", decision_kind="kept",  # optional
)
```

## API

| Call | What it does |
|---|---|
| `rw.init(project, name, *, follows, datasets, motivation, tags, config, total_steps)` | Registers a new experiment in `project` (its name or id; it gets that project's next ID, e.g. `Exp-11`) and starts a run. Prints the experiment URL. An unknown project is an error with a suggestion, so typos never create a project. |
| `rw.init(..., create_project=True)` | Same, but creates `project` first if it doesn't exist (you become its lead). |
| `rw.create_project(name, goal=..., members=[...])` | Creates a project with you as lead. Fails if the name is taken. |
| `rw.init(project, id="Exp-06", resume=True)` | Keeps logging to an existing experiment you own or are assigned to. |
| `run.log(dict, step=None)` / `rw.log(...)` | Logs scalar metrics. Accepts Python numbers, NumPy scalars and 0-d tensors. Without `step`, each call advances the step by one. Uploads in a background thread every second. |
| `run.finish(results=None, decision=None, decision_kind="kept")` / `rw.finish(...)` | Marks the training run finished. The experiment stays **Ongoing** until a decision is recorded, here or with "Record decision" on its page. Then it becomes **Completed**, or **Archived** if `decision_kind="dropped"`. `decision_kind` is one of `kept`, `merged`, `changed`, `dropped`. |
| `rw.register_dataset(name, location=..., description=..., size=..., project=None)` | Adds a dataset to a project (default: the current run's project) so runs can link to it. If the name already exists, it returns that dataset, so it is safe to call at the top of every training script. The web app's **New dataset** form makes the same record. |
| `rw.login(api_key, host)` | Same as `rw login` on the command line. |

Captured automatically: git commit / branch / uncommitted changes, the command
line, the machine name and the Python version.

### What happens when things go wrong

- **Typos in lineage fail fast, before training starts.**
  `rw.init(..., follows="Exp-5")` raises
  `rw.Error: Unknown parent experiment "Exp-5". Did you mean "Exp-05"?`
  Unknown datasets get the same treatment.
- **No motivation → a warning**, and the experiment page asks for one.
- **An uncaught exception** (or Ctrl-C) marks the run as *crashed at step N*.
- **Archived project**: `rw.init` into an archived project is refused (runs that were
  already training when it was archived may still log and finish).
- **Server unreachable**: `rw.init` switches to offline mode and writes to
  `~/.research_workspace_d/offline/`; metrics buffered mid-run are kept the same
  way. Upload later with `rw sync`.

### Command line

```
rw login [KEY] [--host URL]          save your API key (prompted if omitted)
rw whoami                            who the key belongs to and their projects
rw project create NAME [--goal G]    create a project with you as lead
rw project list                      the lab's projects, and which you belong to
rw project archive NAME              make a project read-only (lead only; undo with unarchive)
rw project unarchive NAME            make it active again (lead only)
rw sync                              upload runs logged offline
rw reset --yes                       restore the sample projects (study facilitator)
```

Settings come from arguments, then `RW_API_KEY` / `RW_HOST`, then
`~/.research_workspace_d/config.json` (`RW_CONFIG_DIR` moves that folder).
