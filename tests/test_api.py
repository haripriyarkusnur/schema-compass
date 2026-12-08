"""FastAPI endpoints with a mocked LLM, in-process MCP and in-memory checkpointer."""

from __future__ import annotations

import pytest

pytest.importorskip("fastapi")

from fastapi.testclient import TestClient  # noqa: E402
from langgraph.checkpoint.memory import InMemorySaver  # noqa: E402

from agents.api import create_app  # noqa: E402
from agents.schemas import DocumentExtraction  # noqa: E402
from schemegraph import mcp_server as srv  # noqa: E402

from .conftest import FIXTURE_KB  # noqa: E402
from .test_agents import FakeLLM, turn  # noqa: E402


@pytest.fixture(autouse=True)
def fixture_env(monkeypatch):
    monkeypatch.setenv("SCHEME_DATA_DIR", str(FIXTURE_KB))
    monkeypatch.setenv("GRAPH_BACKEND", "memory")
    srv.reset_kb()
    yield
    srv.reset_kb()


def client(llm=None):
    return TestClient(create_app(llm=llm, transport="inprocess", checkpointer=InMemorySaver()))


def test_health_and_schemes():
    with client() as c:
        h = c.get("/health").json()
        assert h["status"] == "ok" and h["mcp"] is True and h["llm_configured"] is False
        docs = c.get("/documents").json()["documents"]
        assert {d["id"] for d in docs} == {
            "id_card",
            "bank_account",
            "address_proof",
            "income_cert",
            "land_paper",
        }
        s = c.get("/schemes").json()
        assert "notice" in s and len(s["schemes"]) == 5


def test_chat_roundtrip_with_answers_without_llm():
    with client() as c:
        r = c.post(
            "/chat",
            json={
                "session_id": "x",
                "message": "",
                "answers": {"age": 30, "has_bank": "yes"},
                "language": "en",
            },
        )
        assert r.status_code == 200
        body = r.json()
        assert body["profile"] == {"age": 30, "has_bank": True}
        assert {d["scheme_id"] for d in body["results"]["eligible"]} == {
            "base_scheme",
            "bank_scheme",
        }
        assert body["notice"].startswith("Information may be incomplete")
        assert 1 <= len(body["questions"]) <= 2
        # max joining age 60 at age 30: a deadline, also stated in the reply
        [dl] = body["deadlines"]
        assert (dl["scheme_id"], dl["closes_at"], dl["years_left"]) == ("bank_scheme", 61, 31)
        assert "Don't miss these deadlines" in body["reply"]
        assert "until you turn 61" in body["reply"]


def test_chat_with_mocked_llm():
    llm = FakeLLM(turn(updates=[("age", 30, "30")]))
    with client(llm) as c:
        body = c.post("/chat", json={"session_id": "y", "message": "I am 30"}).json()
        assert body["profile"] == {"age": 30}


def test_preflight_endpoint_with_fields_and_text():
    llm = FakeLLM(
        DocumentExtraction(
            doc_type="bank_account",
            subject="applicant",
            name="Suresh Patil",
            dob=None,
            gender=None,
            address=None,
        )
    )
    with client(llm) as c:
        r = c.post(
            "/documents/preflight",
            json={
                "documents": [
                    {"doc_type": "id_card", "fields": {"name": "Ravi Kumar"}},
                    {"text": "Passbook. Name: Suresh Patil"},
                ],
                "scheme_ids": ["bank_scheme"],
            },
        )
        assert r.status_code == 200, r.text
        pf = r.json()["preflight"]
        assert pf["ready_to_submit"] is False
        assert [f["code"] for f in pf["findings"]] == ["NAME_MISMATCH"]


def test_preflight_text_without_llm_is_422():
    with client() as c:
        r = c.post("/documents/preflight", json={"documents": [{"text": "Name: A"}]})
        assert r.status_code == 422


def test_plan_and_eligibility_endpoints():
    with client() as c:
        p = c.post(
            "/plan", json={"scheme_ids": ["bank_scheme"], "held_documents": ["id_card"]}
        ).json()
        assert [s["target_id"] for s in p["plan"]["steps"]] == [
            "bank_account",
            "base_scheme",
            "bank_scheme",
        ]
        e = c.post("/eligibility", json={"profile": {"age": 10}}).json()
        assert [d["scheme_id"] for d in e["ineligible"]] == [
            "bank_scheme",
            "base_scheme",
            "farmer_scheme",
        ]


def test_diagnose_endpoint():
    with client() as c:
        r = c.post("/diagnose", json={"message": "land seeding: NO", "scheme_id": "farmer_scheme"})
        assert r.status_code == 200
        body = r.json()
        assert body["notice"] and body["diagnosis"]["matches"][0]["cause_id"] == "farmer_land"
        assert c.post("/diagnose", json={"message": "x", "scheme_id": "nope"}).status_code == 422
        assert c.post("/diagnose", json={"message": ""}).status_code == 422
        assert len(c.get("/failures").json()["causes"]) == 2


def test_household_endpoint():
    with client() as c:
        hh = {"members": [{"id": "a", "name": "A", "relation": "self", "profile": {"age": 30}}]}
        body = c.post("/household", json={"household": hh}).json()
        assert body["notice"] and body["result"]["members"][0]["member_id"] == "a"
        assert any(q["field"] == "has_bank" for q in body["result"]["questions"])
        assert c.post("/household", json={"household": {"members": []}}).status_code == 422
