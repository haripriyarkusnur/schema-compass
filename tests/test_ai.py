"""AI endpoints: the LLM reads and explains, and every output is checked (mocked LLM, offline)."""

from __future__ import annotations

import pytest

pytest.importorskip("fastapi")

from fastapi.testclient import TestClient  # noqa: E402
from langgraph.checkpoint.memory import InMemorySaver  # noqa: E402

from agents.ai import ImageExtraction, PlainExplanation, PlainPoint, mask_numbers  # noqa: E402
from agents.api import create_app  # noqa: E402
from schemegraph import mcp_server as srv  # noqa: E402
from schemegraph.rag.explain import explain_with_sources  # noqa: E402

from .conftest import FIXTURE_KB  # noqa: E402
from .test_agents import FakeLLM, turn  # noqa: E402

IMG = "A" * 200  # stands in for base64 image data; the fake LLM never looks at it


@pytest.fixture(autouse=True)
def fixture_env(monkeypatch, tmp_path):
    monkeypatch.setenv("SCHEME_DATA_DIR", str(FIXTURE_KB))
    monkeypatch.setenv("GRAPH_BACKEND", "memory")
    monkeypatch.setenv("CHROMA_DIR", str(tmp_path / "chroma"))
    monkeypatch.setenv("RAG_EMBEDDINGS", "hash")
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    srv.reset_kb()
    yield
    srv.reset_kb()


def client(llm=None):
    return TestClient(create_app(llm=llm, transport="inprocess", checkpointer=InMemorySaver()))


def plain(verdict, points=(), summary="You can get it.", next_step=None):
    return PlainExplanation(
        verdict=verdict,
        summary=summary,
        points=[PlainPoint(rule_id=r, text=t) for r, t in points],
        next_step=next_step,
    )


def test_ai_features_say_so_without_a_model():
    with client() as c:
        for path, body in [
            ("/ai/understand", {"message": "I am 30"}),
            ("/ai/explain", {"scheme_id": "base_scheme", "profile": {"age": 30}}),
            ("/ai/scan", {"image_base64": IMG}),
        ]:
            r = c.post(path, json=body)
            assert r.status_code == 503 and "ANTHROPIC_API_KEY" in r.json()["detail"]


def test_understand_proposes_only_values_stated_in_the_message():
    llm = FakeLLM(
        turn(updates=[("age", "30", "I am 30"), ("has_bank", "yes", "I have a bank account")])
    )
    with client(llm) as c:
        r = c.post("/ai/understand", json={"message": "I am 30 years old", "language": "en"})
        body = r.json()
        assert r.status_code == 200
        # has_bank's evidence is not in the message: dropped, never proposed
        assert [(p["field"], p["value"], p["evidence"]) for p in body["proposals"]] == [
            ("age", 30, "I am 30")
        ]
        assert body["proposals"][0]["question"]


def test_explain_keeps_the_engine_verdict_and_fills_skipped_rules():
    llm = FakeLLM(plain("eligible", [("adult", "You are over 18.")], next_step="Bring your ID."))
    with client(llm) as c:
        r = c.post(
            "/ai/explain",
            json={"scheme_id": "bank_scheme", "profile": {"age": 30, "has_bank": True}},
        ).json()
        assert r["ok"] and r["status"] == "eligible"
        texts = {p["rule_id"]: (p["text"], p["ai"]) for p in r["points"]}
        assert texts["adult"] == ("You are over 18.", True)
        # rules the model skipped keep the engine's own words, marked as not AI
        assert texts["max_age"][1] is False and "At most 60" in texts["max_age"][0]
        assert list(texts) == ["has_bank", "adult", "max_age"]  # engine order


def test_explain_discards_text_that_changes_the_verdict():
    llm = FakeLLM(plain("eligible", [("adult", "You qualify!")]))
    with client(llm) as c:
        r = c.post("/ai/explain", json={"scheme_id": "base_scheme", "profile": {"age": 12}}).json()
        assert r == {
            "scheme_id": "base_scheme",
            "status": "ineligible",
            "model": r["model"],
            "ok": False,
            "reason": "verdict_mismatch",
        }


def test_explain_unknown_scheme_is_422():
    with client(FakeLLM(plain("eligible"))) as c:
        assert c.post("/ai/explain", json={"scheme_id": "nope"}).status_code == 422


def test_ask_works_without_a_model_and_refuses_when_sources_are_empty():
    with client() as c:
        r = c.post("/ai/ask", json={"scheme_id": "base_scheme", "question": "Who is excluded?"})
        assert r.status_code == 200
        a = r.json()["answer"]
        assert a["answered"] is False and a["mode"] == "refused"


def test_rag_answer_language_is_requested(monkeypatch):
    import chromadb  # noqa: PLC0415

    from schemegraph.rag.sources import extract_chunks  # noqa: PLC0415
    from schemegraph.rag.store import SourceStore  # noqa: PLC0415

    from .test_rag import HTML, SPEC  # noqa: PLC0415

    cl = chromadb.EphemeralClient()
    try:
        cl.delete_collection("scheme_sources")
    except Exception:  # noqa: BLE001
        pass
    store = SourceStore(embeddings="hash", client=cl)
    store.add(extract_chunks(SPEC, HTML, "text/html"))
    seen = {}

    class LLM:
        def complete(self, system, messages, max_tokens=2048):
            seen["system"] = system
            return "पेंशनभोगी बाहर हैं [1]"

    a = explain_with_sources(
        "Are pensioners excluded?", "farmer_scheme", store=store, llm=LLM(), language="hi"
    )
    assert a.answered and a.mode == "llm" and "Hindi" in seen["system"]


def test_scan_keeps_only_fields_read_on_the_document_and_masks_numbers():
    llm = FakeLLM(
        ImageExtraction(
            transcript="GOVERNMENT OF INDIA\nRavi Kumar\nDOB: 01/02/1990\n1234 5678 9012",
            doc_type="id_card",
            subject="applicant",
            name="Ravi Kumar",
            dob="01/02/1990",
            gender="Male",  # not in the transcript: invented, so dropped
            address=None,
        )
    )
    with client(llm) as c:
        r = c.post("/ai/scan", json={"image_base64": IMG, "media_type": "image/png"}).json()
        assert r["fields"] == {"name": "Ravi Kumar", "dob": "01/02/1990"}
        assert r["dropped"] == ["gender"]
        assert "1234 5678" not in r["transcript"] and "XXXX XXXX 9012" in r["transcript"]
        assert r["doc_type"] == "id_card"


def test_scan_rejects_other_file_types():
    with client(FakeLLM()) as c:
        r = c.post("/ai/scan", json={"image_base64": IMG, "media_type": "application/pdf"})
        assert r.status_code == 422


def test_mask_numbers_leaves_dates_and_short_numbers():
    assert mask_numbers("A/c 123456789012 on 01-02-1990, pin 560001") == (
        "A/c XXXXXXXX9012 on 01-02-1990, pin 560001"
    )
