"""Agents with a mocked LLM and the real MCP server (in-memory transport, fixture data).

No API key is needed. Agents only talk to the MCP server, never to the engine.
"""

from __future__ import annotations

import pytest

pytest.importorskip("langgraph")

from langgraph.checkpoint.memory import InMemorySaver  # noqa: E402

from agents.deps import Deps  # noqa: E402
from agents.graph import build_graph, turn_input  # noqa: E402
from agents.intake import parse_structured, rank_missing_fields  # noqa: E402
from agents.schemas import DocumentExtraction, FieldValue, TurnExtraction  # noqa: E402
from agents.tools_client import InProcessMCPToolClient  # noqa: E402
from schemegraph import mcp_server as srv  # noqa: E402

from .conftest import FIXTURE_KB  # noqa: E402


class FakeLLM:
    """Returns queued structured outputs per schema type; records calls."""

    def __init__(self, *outputs, text="ok [1]"):
        self.queue = list(outputs)
        self.text = text
        self.calls = []

    def complete_json(self, system, messages, schema):
        self.calls.append((schema.__name__, messages))
        for i, o in enumerate(self.queue):
            if isinstance(o, schema):
                return self.queue.pop(i)
        raise AssertionError(f"no queued output for {schema.__name__}")

    def complete(self, system, messages, max_tokens=2048):
        self.calls.append(("text", messages))
        return self.text


def turn(intent="eligibility", updates=(), lang="en", **kw):
    return TurnExtraction(
        intent=intent,
        language=lang,
        profile_updates=[FieldValue(field=f, value=v, evidence=e) for f, v, e in updates],
        held_documents=kw.get("held", []),
        enrolled_schemes=kw.get("enrolled", []),
        scheme_ids=kw.get("schemes", []),
        question=kw.get("question"),
    )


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


@pytest.fixture
async def tools():
    client = await InProcessMCPToolClient().start()
    yield client
    await client.close()


async def _run(graph, message, sid="s1", **kw):
    return await graph.ainvoke(turn_input(message, **kw), {"configurable": {"thread_id": sid}})


# ------------------------------------------------------------------ intake


async def test_intake_extracts_with_evidence_and_drops_invented_values(tools):
    llm = FakeLLM(
        turn(
            updates=[
                ("age", 34, "I am 34"),
                ("has_bank", True, "I have a bank account"),
                ("income", 50000, "earn 50k"),
            ]
        )
    )
    graph = build_graph(Deps(tools, llm), InMemorySaver())
    state = await _run(graph, "Hi, I am 34 and I have a bank account")
    # income's evidence is not in the message -> dropped, never guessed
    assert state["profile"] == {"age": 34, "has_bank": True}
    assert {d["scheme_id"] for d in state["results"]["eligible"]} == {"base_scheme", "bank_scheme"}


async def test_intake_asks_only_missing_fields_two_at_a_time(tools):
    llm = FakeLLM(turn(updates=[("age", "34", "34")]))
    graph = build_graph(Deps(tools, llm), InMemorySaver())
    state = await _run(graph, "34")
    asked = [q["field"] for q in state["questions"]]
    assert 1 <= len(asked) <= 2
    missing = set(
        state["results"]["missing_fields"][i]["id"]
        for i in range(len(state["results"]["missing_fields"]))
    )
    assert set(asked) <= missing
    assert "age" not in asked


async def test_intake_questions_in_hindi(tools):
    llm = FakeLLM(turn(lang="hi"))
    graph = build_graph(Deps(tools, llm), InMemorySaver())
    state = await _run(graph, "नमस्ते")
    assert state["language"] == "hi"
    assert any(q["question"] == "उम्र?" for q in state["questions"])
    assert "जानकारी अधूरी हो सकती है" in state["reply"]


async def test_language_selector_overrides_detected_language(tools):
    llm = FakeLLM(turn(lang="en"))
    graph = build_graph(Deps(tools, llm), InMemorySaver())
    state = await _run(graph, "hello", language="kn")
    assert state["language"] == "kn"


async def test_rejected_value_is_asked_again(tools):
    llm = FakeLLM(turn(updates=[("age", "very old", "very old")]))
    graph = build_graph(Deps(tools, llm), InMemorySaver())
    state = await _run(graph, "I am very old")
    assert "age" not in state["profile"]
    assert state["questions"][0]["field"] == "age"


async def test_no_llm_mode_structured_answers(tools):
    graph = build_graph(Deps(tools, None), InMemorySaver())
    state = await _run(graph, "", answers={"age": "30"})
    assert state["profile"] == {"age": 30}
    state = await _run(graph, "has_bank=yes, income: 50000")
    assert state["profile"] == {"age": 30, "has_bank": True, "income": 50000}


async def test_no_llm_mode_bare_answer_to_single_pending_question(tools):
    from agents.intake import understand

    state = {"asked_fields": ["has_bank"], "profile": {"age": 30}, "turn": {"message": "haan"}}
    out = await understand(state, Deps(tools, None))
    assert out["profile"] == {"age": 30, "has_bank": True}


def test_parse_structured_and_ranking():
    fields = {"age": {}, "has_bank": {}}
    assert parse_structured('{"age": 3, "x": 1}', fields) == {"age": 3}
    assert parse_structured("age=30; has_bank: no", fields) == {"age": "30", "has_bank": "no"}
    results = {"needs_info": [{"missing_fields": ["a", "b"]}, {"missing_fields": ["b"]}]}
    assert rank_missing_fields(results) == ["b", "a"]


# ------------------------------------------------------------------ state persistence


async def test_state_persists_per_session(tools):
    llm = FakeLLM(
        turn(updates=[("age", 30, "30")]),
        turn(updates=[("has_bank", True, "yes")]),
        turn(),
    )
    graph = build_graph(Deps(tools, llm), InMemorySaver())
    await _run(graph, "I am 30", sid="a")
    state = await _run(graph, "yes", sid="a")
    assert state["profile"] == {"age": 30, "has_bank": True}
    assert [m["role"] for m in state["messages"]] == ["user", "assistant", "user", "assistant"]
    other = await _run(graph, "hello", sid="b")
    assert other["profile"] == {}


# ------------------------------------------------------------------ planner


async def test_planner_only_plans_eligible_schemes(tools):
    llm = FakeLLM(
        turn(updates=[("age", 30, "30"), ("has_bank", True, "bank account")]),
        turn(intent="plan", held=["id_card"]),
    )
    graph = build_graph(Deps(tools, llm), InMemorySaver())
    await _run(graph, "I am 30 with a bank account")
    state = await _run(graph, "make my plan, I already have my id card")
    steps = state["plan"]["steps"]
    assert [s["target_id"] for s in steps] == ["bank_account", "base_scheme", "bank_scheme"]
    assert [s["kind"] for s in steps] == ["obtain_document", "apply", "apply"]
    assert "Get Bank account from Office B" in state["reply"]


async def test_planner_with_nothing_eligible(tools):
    graph = build_graph(Deps(tools, FakeLLM(turn(intent="plan"))), InMemorySaver())
    state = await _run(graph, "plan")
    assert state["plan"] is None
    assert "nothing to plan" in state["reply"]


# ------------------------------------------------------------------ documents


async def test_document_agent_extracts_and_preflights(tools):
    llm = FakeLLM(
        turn(intent="documents"),
        DocumentExtraction(
            doc_type="id_card",
            subject="applicant",
            name="Ravi Kumar",
            dob="01/02/1990",
            gender="M",
            address=None,
        ),
        turn(intent="documents"),
        # model "corrects" the DOB -> not verbatim in the text -> dropped
        DocumentExtraction(
            doc_type="bank_account",
            subject="applicant",
            name="Ravi Kumaar",
            dob="1990-02-01",
            gender=None,
            address=None,
        ),
    )
    graph = build_graph(Deps(tools, llm), InMemorySaver())
    await _run(graph, "ID CARD Name: Ravi Kumar DOB: 01/02/1990 Gender: M")
    state = await _run(graph, "BANK PASSBOOK Account holder: Ravi Kumaar DOB 02/01/1990")
    assert state["documents"][1]["dropped"] == ["dob"]
    codes = [f["code"] for f in state["preflight"]["findings"]]
    assert codes == ["NAME_SIMILAR"]
    assert set(state["held_documents"]) == {"id_card", "bank_account"}


# ------------------------------------------------------------------ explainer


async def test_explainer_gives_trace_and_refuses_without_sources(tools):
    llm = FakeLLM(
        turn(intent="explain", schemes=["base_scheme"], question="Why must I be an adult?")
    )
    graph = build_graph(Deps(tools, llm), InMemorySaver())
    state = await _run(graph, "Why must I be an adult for base scheme?")
    assert "Base Scheme: needs_info" in state["reply"]
    assert "https://example.org/base" in state["reply"]
    rag = state["explanation"]["rag"]
    assert rag is not None and rag["answered"] is False  # empty index -> refusal, no guessing


async def test_explainer_asks_which_scheme(tools):
    graph = build_graph(Deps(tools, FakeLLM(turn(intent="explain"))), InMemorySaver())
    state = await _run(graph, "why?")
    assert "Which scheme" in state["reply"]


async def test_reply_stays_short_with_many_schemes(monkeypatch):
    """Real data: eligible listed in full, the rest summarised, fixable near misses grouped."""
    from agents import eligibility

    from .conftest import REAL_DATA

    monkeypatch.setenv("SCHEME_DATA_DIR", str(REAL_DATA))
    srv.reset_kb()
    client = await InProcessMCPToolClient().start()
    try:

        class D:
            tools = client

        state = {"profile": {"age": 34, "has_savings_bank_account": False}, "language": "en"}
        reply = "\n\n".join((await eligibility.run(state, D()))["parts"])
    finally:
        await client.close()
    assert "Pradhan Mantri Jan Dhan Yojana (PMJDY)" in reply  # eligible: full name
    assert reply.count("savings bank") == 1  # one grouped near miss, not one per scheme
    assert "APY" in reply and "PMJJBY" in reply
    assert reply.count("not yet verified") == 1
    assert "Indira Gandhi" not in reply  # ineligible: counted, not listed
