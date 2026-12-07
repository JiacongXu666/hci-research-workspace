"""Tiny JSON-over-HTTP client built on urllib (no third-party dependencies)."""
from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any, Optional


class Error(Exception):
    """A problem the user can fix: bad parent ID, unknown dataset, bad key..."""


class Unreachable(Error):
    """The workspace server could not be reached."""


class Client:
    def __init__(self, host: str, api_key: Optional[str], timeout: float = 10.0):
        self.host = host
        self.api_key = api_key
        self.timeout = timeout

    def request(self, method: str, path: str, body: Any = None) -> dict:
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(f"{self.host}/api{path}", data=data, method=method)
        req.add_header("Content-Type", "application/json")
        req.add_header("User-Agent", "research-workspace-python/0.1")
        if self.api_key:
            req.add_header("Authorization", f"Bearer {self.api_key}")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            try:
                message = json.loads(e.read()).get("error") or e.reason
            except Exception:
                message = e.reason
            raise Error(message) from None
        except (urllib.error.URLError, ConnectionError, TimeoutError, OSError) as e:
            raise Unreachable(
                f"Can't reach the Research Workspace at {self.host} ({getattr(e, 'reason', e)}). "
                "Start it with `npm run dev` in the web directory, or set RW_HOST."
            ) from None

    def get(self, path: str) -> dict:
        return self.request("GET", path)

    def post(self, path: str, body: Any = None) -> dict:
        return self.request("POST", path, body if body is not None else {})
