"""Optional accounts, so a person can open their saved answers on another phone.

The app works fully without one. An account keeps a name, an email, a password hash and
the same inputs a backup file holds (never results: the rules are run again on opening).

Passwords are hashed with scrypt. The session is a random token in an HttpOnly cookie, and
only its SHA-256 is stored, so a copy of the database cannot be used to sign in.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from collections import deque
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator

COOKIE = "sc_session"
SESSION_SECONDS = 30 * 24 * 3600
MAX_DATA_CHARS = 400_000
SCRYPT = {"n": 2**14, "r": 8, "p": 5}  # OWASP's 16 MB setting
ATTEMPTS, ATTEMPT_WINDOW = 8, 15 * 60.0
SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  salt BLOB NOT NULL, hash BLOB NOT NULL, created REAL NOT NULL,
  data TEXT, rev INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, expires REAL NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
"""


def _hash(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, dklen=32, maxmem=64 * 1024 * 1024, **SCRYPT)


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Accounts:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self._db() as db:
            db.executescript(SCHEMA)

    @contextmanager
    def _db(self) -> Iterator[sqlite3.Connection]:
        con = sqlite3.connect(self.path, timeout=10)
        con.row_factory = sqlite3.Row
        con.execute("PRAGMA foreign_keys = ON")
        try:
            with con:
                yield con
        finally:
            con.close()

    def create(self, name: str, email: str, password: str) -> dict[str, str] | None:
        """The new user, or None when the email already has an account."""
        salt, uid = secrets.token_bytes(16), secrets.token_hex(12)
        hashed = _hash(password, salt)
        try:
            with self._db() as db:
                db.execute(
                    "INSERT INTO users (id, email, name, salt, hash, created) VALUES (?,?,?,?,?,?)",
                    (uid, email, name, salt, hashed, time.time()),
                )
        except sqlite3.IntegrityError:
            return None
        return {"id": uid, "name": name, "email": email}

    def check(self, email: str, password: str) -> dict[str, str] | None:
        with self._db() as db:
            row = db.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        # Hash even when the email is unknown, so the time taken does not reveal it.
        hashed = _hash(password, row["salt"] if row else b"\0" * 16)
        if row is None or not hmac.compare_digest(hashed, row["hash"]):
            return None
        return {"id": row["id"], "name": row["name"], "email": row["email"]}

    def open_session(self, user_id: str) -> str:
        token, now = secrets.token_urlsafe(32), time.time()
        with self._db() as db:
            db.execute("DELETE FROM sessions WHERE expires < ?", (now,))
            db.execute(
                "INSERT INTO sessions (token_hash, expires, user_id) VALUES (?,?,?)",
                (_digest(token), now + SESSION_SECONDS, user_id),
            )
        return token

    def close_session(self, token: str) -> None:
        with self._db() as db:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (_digest(token),))

    def user(self, token: str | None) -> dict[str, str] | None:
        if not token:
            return None
        with self._db() as db:
            row = db.execute(
                "SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id "
                "WHERE s.token_hash = ? AND s.expires > ?",
                (_digest(token), time.time()),
            ).fetchone()
        return dict(row) if row else None

    def load(self, user_id: str) -> dict[str, Any]:
        with self._db() as db:
            row = db.execute("SELECT data, rev FROM users WHERE id = ?", (user_id,)).fetchone()
        return {"rev": row["rev"], "data": json.loads(row["data"]) if row["data"] else None}

    def save(self, user_id: str, data: str, base_rev: int) -> int | None:
        """The new revision, or None when another device saved since ``base_rev``."""
        with self._db() as db:
            done = db.execute(
                "UPDATE users SET data = ?, rev = rev + 1 WHERE id = ? AND rev = ?",
                (data, user_id, base_rev),
            ).rowcount
        return base_rev + 1 if done else None

    def delete(self, user_id: str) -> None:
        with self._db() as db:
            db.execute("DELETE FROM users WHERE id = ?", (user_id,))


class Attempts:
    """Slows down password guessing: a few failures per key, then a wait. In memory."""

    def __init__(self) -> None:
        self.failed: dict[str, deque[float]] = {}
        self.lock = threading.Lock()

    def _recent(self, key: str, now: float) -> deque[float]:
        q = self.failed.get(key, deque())
        while q and now - q[0] >= ATTEMPT_WINDOW:
            q.popleft()
        return q

    def blocked(self, key: str) -> bool:
        with self.lock:
            return len(self._recent(key, time.monotonic())) >= ATTEMPTS

    def fail(self, key: str) -> None:
        with self.lock:
            now = time.monotonic()
            if len(self.failed) > 10_000:
                self.failed = {k: q for k in list(self.failed) if (q := self._recent(k, now))}
            q = self._recent(key, now)
            q.append(now)
            self.failed[key] = q

    def clear(self, key: str) -> None:
        with self.lock:
            self.failed.pop(key, None)


class LoginRequest(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", v):
            raise ValueError("not an email address")
        return v


class SignupRequest(LoginRequest):
    name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("name is empty")
        return v.strip()


class SaveRequest(BaseModel):
    base_rev: int = Field(ge=0)
    data: dict[str, Any]


def accounts_router(db_path: str | Path | None = None) -> APIRouter:
    path = db_path or os.environ.get("ACCOUNTS_DB") or ".langgraph_state/accounts.sqlite"
    store: Accounts | None = None
    lock = threading.Lock()
    attempts = Attempts()
    router = APIRouter()

    def accounts() -> Accounts:  # opened on first use, so importing the app writes nothing
        nonlocal store
        with lock:
            if store is None:
                store = Accounts(path)
            return store

    def sign_in(request: Request, response: Response, user: dict[str, str]) -> dict[str, Any]:
        proxied = os.environ.get("TRUST_PROXY") == "1" and request.headers.get(
            "x-forwarded-proto", ""
        ).startswith("https")
        response.set_cookie(
            COOKIE,
            accounts().open_session(user["id"]),
            max_age=SESSION_SECONDS,
            httponly=True,
            samesite="lax",
            secure=proxied or request.url.scheme == "https",
        )
        return {"user": public(user)}

    def public(user: dict[str, str]) -> dict[str, str]:
        return {"name": user["name"], "email": user["email"]}

    def current(request: Request, response: Response) -> dict[str, str]:
        response.headers["Cache-Control"] = "no-store"
        user = accounts().user(request.cookies.get(COOKIE))
        if user is None:
            raise HTTPException(401, "Please sign in.")
        return user

    # Plain (not async) handlers: hashing and SQLite run in a worker thread.

    @router.post("/auth/signup", status_code=201)
    def signup(req: SignupRequest, request: Request, response: Response):
        user = accounts().create(req.name, req.email, req.password)
        if user is None:
            raise HTTPException(409, "This email already has an account.")
        return sign_in(request, response, user)

    @router.post("/auth/login")
    def login(req: LoginRequest, request: Request, response: Response):
        key = req.email
        if attempts.blocked(key):
            raise HTTPException(429, "Too many attempts. Please wait 15 minutes.")
        user = accounts().check(req.email, req.password)
        if user is None:
            attempts.fail(key)
            raise HTTPException(401, "Wrong email or password.")
        attempts.clear(key)
        return sign_in(request, response, user)

    @router.post("/auth/logout")
    def logout(request: Request, response: Response):
        if token := request.cookies.get(COOKIE):
            accounts().close_session(token)
        response.delete_cookie(COOKIE)
        return {"user": None}

    @router.get("/auth/me")
    def me(request: Request, response: Response):
        response.headers["Cache-Control"] = "no-store"
        user = accounts().user(request.cookies.get(COOKIE))
        return {"user": public(user) if user else None}

    @router.get("/account/data")
    def load(request: Request, response: Response):
        return accounts().load(current(request, response)["id"])

    @router.put("/account/data")
    def save(req: SaveRequest, request: Request, response: Response):
        user = current(request, response)
        text = json.dumps(req.data, ensure_ascii=False)
        if len(text) > MAX_DATA_CHARS:
            raise HTTPException(413, "Too much data to save.")
        rev = accounts().save(user["id"], text, req.base_rev)
        if rev is None:
            raise HTTPException(409, "Another device saved newer answers.")
        return {"rev": rev}

    @router.delete("/account")
    def delete(request: Request, response: Response):
        accounts().delete(current(request, response)["id"])
        response.delete_cookie(COOKIE)
        return {"deleted": True}

    return router
