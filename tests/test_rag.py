"""RAG explains with citations and refuses when nothing relevant is retrieved (offline)."""

from __future__ import annotations

import pytest

chromadb = pytest.importorskip("chromadb")

from schemegraph.rag.explain import explain_with_sources  # noqa: E402
from schemegraph.rag.sources import SourceSpec, chunk_blocks, extract_chunks  # noqa: E402
from schemegraph.rag.store import SourceStore  # noqa: E402

HTML = b"""<html><head><title>Farmer Scheme</title></head><body>
<nav>menu</nav>
<h2>Exclusions</h2>
<p>Pensioners receiving a monthly pension of ten thousand rupees or more are excluded from the farmer scheme benefit.</p>
<h2>Benefit</h2>
<p>The benefit is paid in three instalments directly into the bank account of the farmer.</p>
</body></html>"""

SPEC = SourceSpec(scheme_id="farmer_scheme", url="https://example.org/farmer")


class FakeLLM:
    def __init__(self, reply):
        self.reply = reply
        self.calls = []

    def complete(self, system, messages, max_tokens=2048):
        self.calls.append(messages)
        return self.reply

    def complete_json(self, system, messages, schema):  # pragma: no cover
        raise NotImplementedError


@pytest.fixture
def store(tmp_path):
    client = chromadb.EphemeralClient()
    try:  # the ephemeral client can share state within a process; start clean
        client.delete_collection("scheme_sources")
    except Exception:  # noqa: BLE001 - collection did not exist
        pass
    s = SourceStore(path=str(tmp_path / "chroma"), embeddings="hash", client=client)
    s.add(extract_chunks(SPEC, HTML, "text/html"))
    return s


def test_extract_keeps_section_metadata():
    chunks = extract_chunks(SPEC, HTML, "text/html")
    assert {c.section for c in chunks} == {"Exclusions", "Benefit"}
    assert all(c.url == SPEC.url and c.scheme_id == "farmer_scheme" for c in chunks)
    assert not any("menu" in c.text for c in chunks)


def test_chunking_splits_long_sections():
    long = [("S", "word " * 600)]
    chunks = chunk_blocks(SPEC, long)
    assert len(chunks) > 1
    assert all(len(c.text) <= 900 for c in chunks)


def test_answers_with_citations(store):
    llm = FakeLLM("Pensioners getting Rs 10,000 or more a month are excluded [1].")
    a = explain_with_sources("Why are pensioners excluded?", "farmer_scheme", store=store, llm=llm)
    assert a.answered and a.mode == "llm"
    assert a.citations[0].url == SPEC.url
    assert a.citations[0].section == "Exclusions"


def test_refuses_when_nothing_relevant(store):
    llm = FakeLLM("should not be called")
    a = explain_with_sources(
        "What is the capital of France?", "farmer_scheme", store=store, llm=llm
    )
    assert not a.answered and a.mode == "refused"
    assert llm.calls == []


def test_refuses_for_other_scheme(store):
    a = explain_with_sources(
        "Why are pensioners excluded?", "other_scheme", store=store, llm=FakeLLM("x [1]")
    )
    assert not a.answered


def test_refuses_when_llm_says_not_found_or_cites_nothing(store):
    a = explain_with_sources(
        "Why are pensioners excluded?", "farmer_scheme", store=store, llm=FakeLLM("NOT_IN_SOURCES")
    )
    assert not a.answered
    a = explain_with_sources(
        "Why are pensioners excluded?", "farmer_scheme", store=store, llm=FakeLLM("Because.")
    )
    assert not a.answered


def test_extractive_mode_without_llm(store):
    a = explain_with_sources(
        "Why are pensioners excluded?", "farmer_scheme", store=store, use_llm=False
    )
    assert a.answered and a.mode == "extractive"
    assert "[1]" in a.answer


def test_aspnet_form_wrapped_div_layout_is_extracted():
    html = b"<html><head><title>T</title></head><body><form id='f'><div><span>Eligibility: age 18 to 40 years</span></div></form></body></html>"
    chunks = extract_chunks(SPEC, html, "text/html")
    assert chunks and "age 18 to 40" in chunks[0].text


def test_question_words_are_expanded_to_how_documents_say_it():
    from schemegraph.rag.explain import expand  # noqa: PLC0415

    q = expand("Who is excluded?")
    assert q.startswith("Who is excluded?") and "exclusion" in q
    assert expand("What is the capital of France?") == "What is the capital of France?"


def test_short_page_furniture_is_never_a_source():
    from schemegraph.rag.explain import relevant  # noqa: PLC0415
    from schemegraph.rag.store import Chunk  # noqa: PLC0415

    nav = Chunk("Check your eligibility", "s", "u", "x", 0.1)
    body = Chunk("Eligibility: any resident girl child below ten years of age.", "s", "u", "x", 0.5)
    assert relevant("eligibility", [nav, body]) == [body]
