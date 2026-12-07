"""`rw` command line: login, whoami, project, sync, reset."""
from __future__ import annotations

import argparse
import sys
from urllib.parse import quote

from . import login, settings
from .client import Client, Error
from .run import create_project, sync


def _client(args) -> Client:
    client = Client(settings.resolve_host(args.host), settings.resolve_key())
    if not client.api_key:
        raise Error("Not logged in. Run `rw login`.")
    return client


def _cmd_login(args) -> int:
    info = login(args.key, args.host)
    print(f"Logged in as {info['name']} on {info['host']}. Key saved to {info['config']}.")
    return 0


def _cmd_whoami(args) -> int:
    client = _client(args)
    who = client.get("/whoami")
    projects = ", ".join(who["projects"]) or "no projects yet"
    print(f"{who['member']['name']} · {client.host}\nProjects: {projects}")
    return 0


def _cmd_project_create(args) -> int:
    create_project(args.name, goal=args.goal, host=args.host)
    print(f'Next: rw.init("{args.name}", name=...) in your training script.')
    return 0


def _set_status(args, status: str) -> int:
    client = _client(args)
    out = client.request("PATCH", f"/projects/{quote(args.name, safe='')}", {"status": status})["project"]
    if status == "archived":
        print(f"Archived {out['name']}. It is read-only now; new runs are refused. Undo with: rw project unarchive \"{out['name']}\"")
    else:
        print(f"{out['name']} is active again.")
    return 0


def _cmd_project_archive(args) -> int:
    return _set_status(args, "archived")


def _cmd_project_unarchive(args) -> int:
    return _set_status(args, "ongoing")


def _cmd_project_list(args) -> int:
    client = _client(args)
    mine = set(client.get("/whoami")["projects"])
    for p in client.get("/projects"):
        member = "member" if p["name"] in mine else "not a member"
        status = "" if p["status"] == "ongoing" else f" · {p['status']}"
        n = p["experiments"]
        print(f"{p['name']:<28} {n:>3} experiment{'' if n == 1 else 's'} · {member}{status}")
    return 0


def _cmd_sync(args) -> int:
    files = sorted(settings.offline_dir().glob("*.jsonl"))
    if not files:
        print("Nothing to sync.")
        return 0
    failed = 0
    for path in files:
        try:
            sync(path)
        except Error as e:
            failed += 1
            print(f"rw: could not sync {path.name}: {e}", file=sys.stderr)
    return 1 if failed else 0


def _cmd_reset(args) -> int:
    if not args.yes:
        print("This restores the sample projects and deletes everything logged since. Re-run with --yes.")
        return 1
    Client(settings.resolve_host(args.host), settings.resolve_key()).post("/reset")
    print("Workspace reset to the sample projects.")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="rw", description="Research Workspace command line")
    parser.add_argument("--host", help=f"workspace URL (default {settings.DEFAULT_HOST} or $RW_HOST)")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("login", help="save your API key")
    p.add_argument("key", nargs="?", help='API key from "API key & SDK" in the web app (prompted if omitted)')
    p.set_defaults(func=_cmd_login)

    sub.add_parser("whoami", help="show who the saved key belongs to").set_defaults(func=_cmd_whoami)

    proj = sub.add_parser("project", help="create or list projects")
    proj_sub = proj.add_subparsers(dest="project_cmd", required=True)
    p = proj_sub.add_parser("create", help="create a project with you as lead")
    p.add_argument("name")
    p.add_argument("--goal", help="one line on what the project should achieve")
    p.set_defaults(func=_cmd_project_create)
    proj_sub.add_parser("list", help="list the lab's projects").set_defaults(func=_cmd_project_list)
    p = proj_sub.add_parser("archive", help="make a project read-only (lead only, reversible)")
    p.add_argument("name")
    p.set_defaults(func=_cmd_project_archive)
    p = proj_sub.add_parser("unarchive", help="make an archived project active again (lead only)")
    p.add_argument("name")
    p.set_defaults(func=_cmd_project_unarchive)
    # Deleting a project is deliberately web-only: it is permanent, and the web
    # app shows what will be lost and asks for the name to be typed.

    sub.add_parser("sync", help="upload runs that were logged offline").set_defaults(func=_cmd_sync)

    p = sub.add_parser("reset", help="restore the sample projects (facilitator use)")
    p.add_argument("--yes", action="store_true")
    p.set_defaults(func=_cmd_reset)

    args = parser.parse_args(argv)
    try:
        return args.func(args)
    except Error as e:
        print(f"rw: error: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
