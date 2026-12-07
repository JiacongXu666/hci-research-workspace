"""Where credentials live and how the host / key are resolved.

Order of precedence (highest first):
  1. arguments passed to rw.init() / rw.login()
  2. environment variables RW_API_KEY and RW_HOST
  3. the config file written by `rw login` (~/.research_workspace_d/config.json,
     or $RW_CONFIG_DIR/config.json)
"""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Optional

DEFAULT_HOST = "http://localhost:5176"


def config_dir() -> Path:
    return Path(os.environ.get("RW_CONFIG_DIR", Path.home() / ".research_workspace_d"))


def config_file() -> Path:
    return config_dir() / "config.json"


def offline_dir() -> Path:
    return config_dir() / "offline"


def load() -> dict:
    try:
        return json.loads(config_file().read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def save(**values) -> Path:
    data = load()
    data.update({k: v for k, v in values.items() if v is not None})
    path = config_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2))
    try:
        path.chmod(0o600)  # the file holds an API key
    except OSError:
        pass
    return path


def resolve_host(host: Optional[str] = None) -> str:
    return (host or os.environ.get("RW_HOST") or load().get("host") or DEFAULT_HOST).rstrip("/")


def resolve_key(api_key: Optional[str] = None) -> Optional[str]:
    return api_key or os.environ.get("RW_API_KEY") or load().get("api_key")
