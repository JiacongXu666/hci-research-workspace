"""Research Workspace Python SDK.

    import research_workspace as rw

    run = rw.init("FlickerFree", name="Follow-up experiment",
                  follows="Exp-05", datasets=["DAVIS-2017"],
                  motivation="Check whether the earlier result holds on a different dataset.",
                  config={"lr": 1e-4, "frames": 32})
    for step in range(steps):
        rw.log({"train/loss": loss}, step=step)
    rw.finish(results="FVD 355; steadier on fast motion")
"""
from .client import Error
from .run import Run, create_project, current, finish, init, log, register_dataset
from .settings import DEFAULT_HOST

__all__ = ["init", "log", "finish", "create_project", "register_dataset", "login", "current", "Run", "Error", "DEFAULT_HOST"]
__version__ = "0.1.0"


def login(api_key=None, host=None, *, verify=True):
    """Store an API key (and optionally a host) for future runs."""
    from . import settings
    from .client import Client

    if not api_key:
        import getpass

        api_key = getpass.getpass("API key (Settings → API key in the web app): ").strip()
    host = settings.resolve_host(host)
    if verify:
        who = Client(host, api_key).get("/whoami")
        name = who["member"]["name"]
    else:
        name = None
    path = settings.save(api_key=api_key, host=host)
    return {"name": name, "host": host, "config": str(path)}
