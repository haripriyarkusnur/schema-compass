"""Accounts: sign up, sign in, saved answers, and what must not leak."""

from __future__ import annotations

import sqlite3

import pytest

pytest.importorskip("fastapi")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from agents.accounts import ATTEMPTS, COOKIE, accounts_router  # noqa: E402

ASHA = {"name": " Asha ", "email": "Asha@Example.com", "password": "correct horse"}
LOGIN = {"email": "asha@example.com", "password": "correct horse"}


@pytest.fixture
def app(tmp_path):
    app = FastAPI()
    app.include_router(accounts_router(tmp_path / "accounts.sqlite"))
    return app


def test_sign_up_sign_out_and_sign_in(app):
    c = TestClient(app)
    assert c.get("/auth/me").json() == {"user": None}
    r = c.post("/auth/signup", json=ASHA)
    assert r.status_code == 201
    assert r.json() == {"user": {"name": "Asha", "email": "asha@example.com"}}
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie
    token = c.cookies[COOKIE]
    c.post("/auth/logout")
    assert c.get("/auth/me").json() == {"user": None}
    # signing out ends the session on the server, not only in this browser
    c.cookies.set(COOKIE, token)
    assert c.get("/account/data").status_code == 401
    assert TestClient(app).post("/auth/login", json=LOGIN).status_code == 200


def test_cookie_is_secure_behind_https(app):
    r = TestClient(app, base_url="https://testserver").post("/auth/signup", json=ASHA)
    assert "secure" in r.headers["set-cookie"].lower()


def test_rejects_wrong_duplicate_and_weak(app):
    c = TestClient(app)
    c.post("/auth/signup", json=ASHA)
    assert c.post("/auth/signup", json=ASHA).status_code == 409
    wrong = c.post("/auth/login", json={**LOGIN, "password": "nope"})
    unknown = c.post("/auth/login", json={**LOGIN, "email": "x@example.com"})
    assert wrong.status_code == unknown.status_code == 401 and wrong.json() == unknown.json()
    for bad in ({"password": "short"}, {"email": "nope"}, {"name": "  "}):
        assert c.post("/auth/signup", json={**ASHA, **bad}).status_code == 422


def test_guessing_is_slowed_down(app):
    c = TestClient(app)
    c.post("/auth/signup", json=ASHA)
    for _ in range(ATTEMPTS):
        assert c.post("/auth/login", json={**LOGIN, "password": "nope"}).status_code == 401
    assert c.post("/auth/login", json=LOGIN).status_code == 429


def test_saved_answers_are_private_and_never_silently_overwritten(app):
    phone, laptop, other = TestClient(app), TestClient(app), TestClient(app)
    phone.post("/auth/signup", json=ASHA)
    laptop.post("/auth/login", json=LOGIN)
    other.post("/auth/signup", json={**ASHA, "email": "b@example.com"})
    assert phone.get("/account/data").json() == {"rev": 0, "data": None}
    assert phone.put("/account/data", json={"base_rev": 0, "data": {"a": 1}}).json() == {"rev": 1}
    # the laptop has not seen revision 1 yet
    assert laptop.put("/account/data", json={"base_rev": 0, "data": {}}).status_code == 409
    assert laptop.get("/account/data").json() == {"rev": 1, "data": {"a": 1}}
    assert other.get("/account/data").json()["data"] is None
    huge = {"base_rev": 1, "data": {"a": "x" * 400_001}}
    assert phone.put("/account/data", json=huge).status_code == 413


def test_delete_removes_everything_and_secrets_are_never_stored(app, tmp_path):
    c = TestClient(app)
    c.post("/auth/signup", json=ASHA)
    raw = (tmp_path / "accounts.sqlite").read_bytes()
    assert ASHA["password"].encode() not in raw and c.cookies[COOKIE].encode() not in raw
    assert c.delete("/account").status_code == 200
    con = sqlite3.connect(tmp_path / "accounts.sqlite")
    assert con.execute(
        "SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM sessions)"
    ).fetchone() == (0, 0)
    con.close()
    assert c.post("/auth/login", json=LOGIN).status_code == 401
