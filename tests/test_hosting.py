"""What a public deployment relies on: hosting, limits, lost sessions, model outages."""

from __future__ import annotations

import sqlite3

import pytest

pytest.importorskip("fastapi")

from fastapi.testclient import TestClient  # noqa: E402
from langgraph.checkpoint.memory import InMemorySaver  # noqa: E402

from agents.api import create_app  # noqa: E402
from agents.hosting import sources_indexed  # noqa: E402
from schemegraph.llm import DailyBudget, LLMUnavailable  # noqa: E402

from .test_agents import FakeLLM, turn  # noqa: E402
from .test_api import fixture_env  # noqa: E402, F401  (autouse: synthetic data)


def client(llm=None):
    return TestClient(create_app(llm=llm, transport="inprocess", checkpointer=InMemorySaver()))


def say(c, message="", session="s", **kw):
    return c.post("/chat", json={"session_id": session, "message": message, "language": "en", **kw})


def test_off_topic_message_gets_a_reply():
    with client(FakeLLM(turn(intent="other"))) as c:
        r = say(c, "What is the weather today?")
    assert r.status_code == 200 and "scheme" in r.json()["reply"].lower()


def test_model_outage_falls_back_to_the_parser():
    class Down:
        def complete_json(self, *a):
            raise LLMUnavailable("limit")

        def complete(self, *a):
            raise LLMUnavailable("limit")

    with client(Down()) as c:
        r = say(c, "age=30")
    assert r.status_code == 200 and r.json()["profile"] == {"age": 30}


def test_lost_session_continues_from_the_browsers_answers():
    saved = {"age": 30, "has_bank": True, "not_a_field": 1}
    with client() as c:  # a fresh server that has never seen this session
        body = say(c, "age=31", saved_profile=saved).json()
        assert body["profile"] == {"age": 31, "has_bank": True}
        # a live session wins over whatever the browser sends
        body = say(c, saved_profile={"age": 99}).json()
        assert body["profile"]["age"] == 31


def test_forget_deletes_the_conversation():
    with client() as c:
        say(c, "age=30")
        assert c.delete("/chat/s").json() == {"deleted": True}
        assert say(c).json()["profile"] == {}


def test_rate_limits_per_visitor(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_PER_MINUTE", "3")
    monkeypatch.setenv("AI_RATE_LIMIT_PER_MINUTE", "1")
    monkeypatch.setenv("TRUST_PROXY", "1")
    ask = {"message": "hello"}
    with client() as c:
        a, b = ({"X-Forwarded-For": ip} for ip in ("1.1.1.1", "2.2.2.2"))
        assert c.post("/ai/understand", json=ask, headers=a).status_code == 503  # no model
        assert c.post("/api/ai/understand", json=ask, headers=a).status_code == 429
        assert c.post("/eligibility", json={}, headers=a).status_code == 200
        blocked = c.post("/eligibility", json={}, headers=a)
        assert blocked.status_code == 429 and blocked.headers["retry-after"] == "60"
        assert c.post("/eligibility", json={}, headers=b).status_code == 200
        assert c.get("/health", headers=a).status_code == 200  # reading is not limited


def test_daily_budget_resets_the_next_day(monkeypatch):
    monkeypatch.setenv("LLM_DAILY_LIMIT", "2")
    now = [86_400.0 * 5]
    monkeypatch.setattr("schemegraph.llm.time.time", lambda: now[0])
    b = DailyBudget()
    b.spend()
    b.spend()
    with pytest.raises(LLMUnavailable):
        b.spend()
    now[0] += 86_400
    b.spend()


def test_serves_the_web_app_beside_the_api(monkeypatch, tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<title>app</title>")
    (tmp_path / "assets" / "a-1.js").write_text("1")
    monkeypatch.setenv("STATIC_DIR", str(tmp_path))
    with client() as c:
        page = c.get("/")
        assert "<title>app</title>" in page.text and page.headers["cache-control"] == "no-cache"
        assert "default-src 'self'" in page.headers["content-security-policy"]
        assert "immutable" in c.get("/assets/a-1.js").headers["cache-control"]
        missing = c.get("/assets/missing.js")
        assert missing.status_code == 404 and "cache-control" not in missing.headers
        assert c.get("/api/health").json()["status"] == "ok"
        assert c.get("/api/schemes").json()["schemes"]


def test_sources_indexed_needs_actual_content(monkeypatch, tmp_path):
    monkeypatch.setenv("CHROMA_DIR", str(tmp_path))
    assert sources_indexed() is False
    con = sqlite3.connect(tmp_path / "chroma.sqlite3")
    con.execute("CREATE TABLE embeddings (id INTEGER)")
    con.commit()
    assert sources_indexed() is False
    con.execute("INSERT INTO embeddings VALUES (1)")
    con.commit()
    con.close()
    assert sources_indexed() is True
