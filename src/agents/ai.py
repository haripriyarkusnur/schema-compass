"""AI helpers behind the web app's "AI" features. The LLM only reads and explains:
eligibility always comes from the rule engine, and every output is checked before use.

* ``preview_answers``  - free text -> proposed profile answers, each with the user's own words
  as evidence, for the person to confirm before anything is saved.
* ``plain_explanation`` - the engine's decision rewritten in simple Hindi/Kannada/English.
  The model must restate the engine's verdict; if it does not, its text is discarded.
* ``ask``               - a question about a scheme answered only from indexed official
  sources, with citations, or refused (RAG, via the MCP ``explain_with_sources`` tool).
* ``scan_document``     - a photo of a document -> a transcript and fields. Every field must
  appear in the transcript; ID numbers are masked. The image is not stored.
"""

from __future__ import annotations

import json
import re
from typing import Any, Literal

from pydantic import BaseModel, Field

from schemegraph.llm import model_name

from . import i18n, intake
from .deps import Deps
from .documents import FIELDS as DOC_FIELDS
from .documents import _norm as doc_norm

LANGUAGE_NAMES = {
    "en": "English",
    "hi": "Hindi (Devanagari script)",
    "kn": "Kannada (Kannada script)",
}


class AIUnavailable(RuntimeError):
    """No LLM configured (ANTHROPIC_API_KEY unset)."""


def _need_llm(deps: Deps) -> None:
    if deps.llm is None:
        raise AIUnavailable(
            "This needs an AI model: set ANTHROPIC_API_KEY and restart the backend."
        )


# ---------------------------------------------------------------- free-text answers


async def preview_answers(
    deps: Deps, message: str, lang: str, pending: list[str] | None = None
) -> dict[str, Any]:
    """What the assistant understood from a free-text message, without saving anything."""
    _need_llm(deps)
    state = {
        "turn": {"message": message, "answers": {}},
        "language": lang,
        "profile": {},
        "asked_fields": pending or [],
        "held_documents": [],
        "enrolled_schemes": [],
    }
    out = await intake.understand(state, deps)
    turn = out["turn"]
    fields = await deps.fields()
    evidence = turn.get("evidence") or {}
    proposals = [
        {
            "field": f,
            "value": v,
            "evidence": evidence.get(f),
            "question": i18n.question_for(fields[f], lang),
            "type": fields[f]["type"],
        }
        for f, v in out["profile"].items()
        if f in fields and f in evidence  # only values the user's own words state
    ]
    return {
        "intent": turn.get("intent", "eligibility"),
        "language": out.get("language") or lang,
        "proposals": proposals,
        "rejected": sorted(turn.get("rejected") or {}),
        "held_documents": out.get("held_documents") or [],
    }


# ---------------------------------------------------------------- plain-language explanation


class PlainPoint(BaseModel):
    rule_id: str = Field(description="The rule_id this sentence explains")
    text: str = Field(description="One short, simple sentence for this rule")


class PlainExplanation(BaseModel):
    verdict: Literal["eligible", "needs_info", "ineligible"] = Field(
        description="The verdict exactly as given by the rule engine"
    )
    summary: str = Field(description="One or two simple sentences")
    points: list[PlainPoint]
    next_step: str | None = Field(description="One practical next step, or null")


PLAIN_SYSTEM = """You explain a rule engine's decision about an Indian welfare scheme in
very simple words, for someone who may have had little schooling. Write in {language}.

- The verdict is FINAL and comes from the rule engine. Copy it exactly into `verdict`.
  Never change, soften or question it.
- Use only the rules and facts given. Do not add conditions, amounts, dates or
  advice that are not in the input.
- One point per rule, with the same rule_id, at most 25 words, speaking to the person
  as "you". Keep numbers as they are.
- summary: one or two sentences. next_step: one practical step based only on the
  missing answers or missing documents given, or null."""


async def plain_explanation(
    deps: Deps,
    scheme_id: str,
    profile: dict[str, Any],
    lang: str,
    held_documents: list[str] | None = None,
) -> dict[str, Any]:
    _need_llm(deps)
    res = await deps.tools.call(
        "explain_decision",
        {"scheme_id": scheme_id, "profile": profile, "held_documents": held_documents or []},
    )
    if "error" in res:
        raise ValueError(res["error"])
    d = res["decision"]
    payload = {
        "scheme": d["scheme_name"],
        "benefit": d["benefit"],
        "verdict": d["status"],
        "rules": [
            {"rule_id": r["rule_id"], "outcome": r["outcome"], "explanation": r["explanation"]}
            for r in d["trace"]
        ],
        "missing_answers": d["missing_fields"],
        "missing_documents": d["missing_documents"],
    }
    ex: PlainExplanation = await deps.llm_json(
        PLAIN_SYSTEM.format(language=LANGUAGE_NAMES.get(lang, "English")),
        [{"role": "user", "content": json.dumps(payload, ensure_ascii=False)}],
        PlainExplanation,
    )
    base = {"scheme_id": scheme_id, "status": d["status"], "model": model_name()}
    if ex.verdict != d["status"]:
        # The model disagreed with the engine: discard everything it wrote.
        return {**base, "ok": False, "reason": "verdict_mismatch"}
    by_rule = {p.rule_id: p.text for p in ex.points}
    points = [
        {
            "rule_id": r["rule_id"],
            "outcome": r["outcome"],
            # a rule the model skipped keeps the engine's own wording
            "text": by_rule.get(r["rule_id"]) or r["explanation"],
            "ai": r["rule_id"] in by_rule,
        }
        for r in d["trace"]
    ]
    return {**base, "ok": True, "summary": ex.summary, "points": points, "next_step": ex.next_step}


# ---------------------------------------------------------------- ask the official sources (RAG)


async def ask(deps: Deps, scheme_id: str, question: str, lang: str) -> dict[str, Any]:
    """Works without an LLM too: then the answer is the relevant passages themselves."""
    query = question
    if lang != "en" and deps.llm is not None:
        # the index is English: search with an English version of the question
        query = (
            await deps.llm_text(
                "Translate the user's question into English for a document search. "
                "Reply with the translation only.",
                [{"role": "user", "content": question}],
                max_tokens=200,
            )
        ).strip() or question
    res = await deps.tools.call(
        "explain_with_sources", {"question": query, "scheme_id": scheme_id, "language": lang}
    )
    if "error" in res:
        raise ValueError(res["error"])
    return {"answer": res["answer"], "query": query, "notice": res.get("notice")}


# ---------------------------------------------------------------- read a document photo


class ImageExtraction(BaseModel):
    transcript: str = Field(
        description="All text printed on the document, line by line, exactly as printed"
    )
    doc_type: str = Field(description="One of the provided document ids, or 'unknown'")
    subject: Literal["applicant", "child", "other"]
    name: str | None = Field(description="Holder's name copied exactly as printed, or null")
    dob: str | None = Field(description="Date (or year) of birth exactly as printed, or null")
    gender: str | None = Field(description="Gender exactly as printed, or null")
    address: str | None = Field(description="Address exactly as printed, or null")


SCAN_SYSTEM = """You read a photo of an Indian identity or supporting document.
First write `transcript`: all text you can read, line by line, exactly as printed (keep
the original script). Then copy fields EXACTLY as they appear in your transcript; do not
correct spelling, reformat dates or translate. Use null for anything not visible or not
readable. Never guess a blurred or hidden value. doc_type must be one of the provided
document ids, or "unknown". subject is "child" for a child's birth certificate."""

MEDIA_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
_LONG_NUMBER = re.compile(r"(?:\d[ ]?){8,}\d")


def mask_numbers(text: str) -> str:
    """Hide all but the last 4 digits of long numbers (Aadhaar, account numbers)."""

    def hide(m: re.Match[str]) -> str:
        s = m.group(0)
        keep = 4
        out = []
        for ch in reversed(s):
            if ch.isdigit() and keep > 0:
                out.append(ch)
                keep -= 1
            else:
                out.append("X" if ch.isdigit() else ch)
        return "".join(reversed(out))

    return _LONG_NUMBER.sub(hide, text)


async def scan_document(
    deps: Deps, image_b64: str, media_type: str, doc_type_hint: str | None = None
) -> dict[str, Any]:
    _need_llm(deps)
    if media_type not in MEDIA_TYPES:
        raise ValueError(f"unsupported image type {media_type}")
    docs = await deps.documents()
    known = {d["id"] for d in docs}
    prompt = f"Document ids: {json.dumps([{'id': d['id'], 'name': d['name']} for d in docs])}\n" + (
        f"The user says this is: {doc_type_hint}\n" if doc_type_hint else ""
    )
    content = [
        {
            "type": "image",
            "source": {"type": "base64", "media_type": media_type, "data": image_b64},
        },
        {"type": "text", "text": prompt + "Read this document."},
    ]
    ex: ImageExtraction = await deps.llm_json(
        SCAN_SYSTEM, [{"role": "user", "content": content}], ImageExtraction
    )
    transcript = ex.transcript or ""
    norm = doc_norm(transcript)
    fields, dropped = {}, []
    for f in DOC_FIELDS:
        v = getattr(ex, f)
        if v is None or not str(v).strip():
            continue
        if doc_norm(v) in norm:  # must be something actually read on the document
            fields[f] = mask_numbers(str(v))
        else:
            dropped.append(f)
    doc_type = (
        doc_type_hint
        if doc_type_hint in known
        else (ex.doc_type if ex.doc_type in known else "unknown")
    )
    return {
        "doc_type": doc_type,
        "subject": ex.subject,
        "fields": fields,
        "dropped": dropped,
        "transcript": mask_numbers(transcript),
    }
