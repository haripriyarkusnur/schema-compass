"""explain_with_sources: answer a 'why' question with citations, or refuse."""

from __future__ import annotations

import os
import re

from pydantic import BaseModel, Field

from ..llm import LLM, get_llm
from .store import Chunk, SourceStore, content_words

NOT_FOUND = "NOT_IN_SOURCES"

SYSTEM = f"""You explain Indian government welfare schemes in plain language.
Answer ONLY from the numbered source excerpts provided. Cite every claim with the
excerpt number in square brackets, e.g. [1]. Do not use outside knowledge.
Never state whether this particular user is eligible: eligibility is decided by a
separate rule engine. If the excerpts do not answer the question, reply with
exactly {NOT_FOUND}. Keep answers short (under 120 words)."""

LANGUAGE_NAMES = {
    "en": "English",
    "hi": "Hindi (Devanagari script)",
    "kn": "Kannada (Kannada script)",
}


class Citation(BaseModel):
    index: int
    url: str
    section: str
    snippet: str


class Answer(BaseModel):
    answered: bool
    answer: str
    citations: list[Citation] = Field(default_factory=list)
    mode: str = "llm"  # llm | extractive | refused
    refusal_reason: str | None = None


def max_distance() -> float:
    return float(os.environ.get("RAG_MAX_DISTANCE", "0.75"))


MIN_CHUNK_CHARS = 60  # shorter passages are page furniture ("Check your eligibility")

# How people ask vs. how official documents say it. Used only to find passages: the
# answer still has to come from (and cite) the passages found.
EXPANSIONS = {
    "excluded": "exclusion exclusions not eligible",
    "exclude": "exclusion exclusions not eligible",
    "cannot": "exclusion not eligible",
    "ineligible": "exclusion not eligible",
    "apply": "application register registration enrol enrolment open",
    "enrol": "enrolment application register registration open",
    "enroll": "enrolment application register registration open",
    "join": "enrolment joining subscriber",
    "register": "registration application enrol",
    "documents": "document aadhaar certificate kyc proof",
    "papers": "document documents aadhaar certificate",
    "money": "amount benefit instalment",
    "much": "amount",
    "benefit": "benefits amount",
}


def expand(question: str) -> str:
    extra = [EXPANSIONS[w] for w in sorted(content_words(question)) if w in EXPANSIONS]
    return " ".join([question, *extra])


def relevant(question: str, chunks: list[Chunk], threshold: float | None = None) -> list[Chunk]:
    """Keep chunks close in embedding space AND sharing at least one content word,
    best first (closeness, then words shared)."""
    threshold = max_distance() if threshold is None else threshold
    q = content_words(question)
    keep = [
        (c, len(q & content_words(c.text)))
        for c in chunks
        if c.distance <= threshold and len(c.text) >= MIN_CHUNK_CHARS
    ]
    keep = [(c, n) for c, n in keep if n]
    keep.sort(key=lambda cn: cn[0].distance - 0.03 * cn[1])
    return [c for c, _ in keep]


def _refuse(scheme_id: str, reason: str) -> Answer:
    return Answer(
        answered=False,
        answer=(
            f"I could not find this in the indexed official sources for '{scheme_id}', so I "
            "won't guess. Please check the official scheme page or ask the issuing office."
        ),
        mode="refused",
        refusal_reason=reason,
    )


def explain_with_sources(
    question: str,
    scheme_id: str,
    store: SourceStore | None = None,
    llm: LLM | None = None,
    k: int = 4,
    use_llm: bool = True,
    language: str = "en",
) -> Answer:
    store = store or SourceStore()
    query = expand(question)
    hits = relevant(query, store.query(query, scheme_id, k=k * 2))[:k]
    if not hits:
        return _refuse(scheme_id, "no relevant source passages retrieved")
    citations = [
        Citation(index=i, url=c.url, section=c.section, snippet=c.text[:300])
        for i, c in enumerate(hits, start=1)
    ]
    llm = llm if llm is not None else (get_llm() if use_llm else None)
    if llm is None:
        # No LLM configured: return the passages themselves (still cited, still no guessing).
        body = "\n".join(f"[{c.index}] {c.snippet}" for c in citations)
        return Answer(
            answered=True,
            answer=f"Relevant passages from official sources:\n{body}",
            citations=citations,
            mode="extractive",
        )

    context = "\n\n".join(
        f"[{c.index}] ({c.url} - {c.section})\n{h.text}"
        for c, h in zip(citations, hits, strict=True)
    )
    lang_rule = (
        f"\nWrite the answer in {LANGUAGE_NAMES[language]}; keep the [n] citation markers."
        if language in LANGUAGE_NAMES and language != "en"
        else ""
    )
    text = llm.complete(
        SYSTEM + lang_rule,
        [{"role": "user", "content": f"Sources:\n{context}\n\nQuestion: {question}"}],
        max_tokens=600,
    )
    if NOT_FOUND in text:
        return _refuse(scheme_id, "sources retrieved but they do not answer the question")
    used = {int(n) for n in re.findall(r"\[(\d+)\]", text)}
    valid = [c for c in citations if c.index in used]
    if not valid:
        return _refuse(scheme_id, "model answer carried no citation to a retrieved source")
    return Answer(answered=True, answer=text, citations=valid, mode="llm")
