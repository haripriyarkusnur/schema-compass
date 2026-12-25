"""What a public, single-container deployment needs: the built web app served next to the
API, a per-visitor rate limit, and safe response headers. All of it is off or harmless in
local development, where Vite serves the frontend.
"""

from __future__ import annotations

import os
import sqlite3
import time
from collections import deque
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

WINDOW = 60.0
MAX_CLIENTS = 10_000
FONTS = "https://fonts.googleapis.com https://fonts.gstatic.com"
CSP = (
    "default-src 'self'; img-src 'self' data: blob:; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    f"font-src 'self' https://fonts.gstatic.com; connect-src 'self' {FONTS}; "
    "object-src 'none'; base-uri 'self'; form-action 'self'"
)


class StripApiPrefix:
    """The web app calls /api/...; in development Vite removes the prefix, here we do."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["path"].startswith("/api/"):
            path = scope["path"][4:]
            scope = {**scope, "path": path, "raw_path": path.encode()}
        await self.app(scope, receive, send)


class RateLimit:
    """Sliding one-minute window per visitor for POST and PUT requests; AI calls have a lower limit.

    In memory, per process: enough for a demo on one instance. The hard ceiling on model
    cost is LLM_DAILY_LIMIT, which does not depend on telling visitors apart.
    """

    def __init__(self, app: ASGIApp):
        self.app = app
        self.limit = int(os.environ.get("RATE_LIMIT_PER_MINUTE") or 0)
        self.ai_limit = int(os.environ.get("AI_RATE_LIMIT_PER_MINUTE") or 0)
        self.trust_proxy = os.environ.get("TRUST_PROXY") == "1"
        self.hits: dict[tuple[str, str], deque[float]] = {}

    def _client(self, scope: Scope) -> str:
        if self.trust_proxy:
            for k, v in scope["headers"]:
                if k == b"x-forwarded-for":
                    return v.decode("latin-1").split(",")[0].strip()
        return (scope.get("client") or ("unknown", 0))[0]

    def _allowed(self, key: tuple[str, str], limit: int, now: float) -> bool:
        if limit <= 0:
            return True
        if len(self.hits) > MAX_CLIENTS:
            self.hits = {k: q for k, q in self.hits.items() if q and now - q[-1] < WINDOW}
        q = self.hits.setdefault(key, deque())
        while q and now - q[0] >= WINDOW:
            q.popleft()
        if len(q) >= limit:
            return False
        q.append(now)
        return True

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] in ("POST", "PUT"):
            who, now = self._client(scope), time.monotonic()
            ok = self._allowed((who, "all"), self.limit, now)
            if ok and scope["path"].startswith("/ai/"):
                ok = self._allowed((who, "ai"), self.ai_limit, now)
            if not ok:
                res = JSONResponse(
                    {"detail": "Too many requests. Please wait a minute and try again."},
                    status_code=429,
                    headers={"Retry-After": "60"},
                )
                await res(scope, receive, send)
                return
        await self.app(scope, receive, send)


class Frontend(StaticFiles):
    """The Vite build: hashed assets are cached for good, everything else is re-checked."""

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        hashed = scope["path"].startswith("/assets/")

        async def with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                ok = message["status"] in (200, 304)
                cache = b"public, max-age=31536000, immutable" if hashed and ok else b"no-cache"
                message["headers"] = [
                    *message["headers"],
                    (b"cache-control", cache),
                    (b"content-security-policy", CSP.encode()),
                    (b"x-content-type-options", b"nosniff"),
                    (b"referrer-policy", b"strict-origin-when-cross-origin"),
                ]
            await send(message)

        await super().__call__(scope, receive, with_headers)


def mount_frontend(app: FastAPI) -> None:
    """Serve STATIC_DIR at / (after every API route) when it holds a build."""
    static = os.environ.get("STATIC_DIR")
    if static and (Path(static) / "index.html").is_file():
        app.mount("/", Frontend(directory=static, html=True), name="web")


def sources_indexed() -> bool:
    """Is there a document index to answer "ask about a scheme" from? (scripts/ingest.py)"""
    db = Path(os.environ.get("CHROMA_DIR") or ".chroma") / "chroma.sqlite3"
    if not db.is_file():
        return False
    try:
        con = sqlite3.connect(f"{db.resolve().as_uri()}?mode=ro", uri=True)
        try:
            return con.execute("SELECT EXISTS(SELECT 1 FROM embeddings)").fetchone()[0] == 1
        finally:
            con.close()
    except sqlite3.Error:
        return False
