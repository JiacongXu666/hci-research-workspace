"""Captures where a run came from: git commit, command line, host, Python."""
from __future__ import annotations

import platform
import socket
import subprocess
import sys
from typing import Optional


def _git(*args: str) -> Optional[str]:
    try:
        out = subprocess.run(
            ["git", *args], capture_output=True, text=True, timeout=3, check=True
        ).stdout.strip()
        return out or None
    except Exception:
        return None


def git_info() -> Optional[dict]:
    commit = _git("rev-parse", "--short", "HEAD")
    if not commit:
        return None
    return {
        "commit": commit,
        "branch": _git("rev-parse", "--abbrev-ref", "HEAD"),
        "dirty": bool(_git("status", "--porcelain")),
    }


def capture() -> dict:
    return {
        "git": git_info(),
        "command": " ".join(["python", *sys.argv]) if sys.argv and sys.argv[0] else None,
        "host": socket.gethostname(),
        "python": platform.python_version(),
    }
