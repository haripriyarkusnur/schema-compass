"""Document agent: extracts fields from OCR/pasted document text with a strict JSON
schema, then calls the MCP preflight_check tool.

Extracted values must appear verbatim in the source text; anything else is dropped
and reported, so the model cannot invent a name or date.
"""

from __future__ import annotations

import json
import re
from typing import Any

from . import i18n
from .deps import Deps
from .schemas import DocumentExtraction

SYSTEM = """You read the text of an Indian identity or supporting document (it may be
OCR output with errors) and extract fields. Copy every value EXACTLY as printed in the
text; do not correct spelling, reformat dates or translate. Use null for anything not
present. doc_type must be one of the provided document ids, or "unknown".
subject is "child" for a child's birth certificate, otherwise "applicant"."""

FIELDS = ("name", "dob", "gender", "address")


def _norm(s: str) -> str:
    return re.sub(r"[\s,.:;]+", " ", str(s)).strip().casefold()


async def extract(deps: Deps, text: str, doc_type_hint: str | None = None) -> dict[str, Any]:
    """Return {"doc_type", "subject", "fields", "dropped"} for one document's text."""
    if deps.llm is None:
        raise RuntimeError(
            "document extraction needs an LLM (set ANTHROPIC_API_KEY) or pre-extracted fields"
        )
    docs = await deps.documents()
    msg = (
        f"Document ids: {json.dumps([{'id': d['id'], 'name': d['name']} for d in docs])}\n"
        + (f"The user says this is: {doc_type_hint}\n" if doc_type_hint else "")
        + f"Document text:\n<<<\n{text}\n>>>"
    )
    ex: DocumentExtraction = await deps.llm_json(
        SYSTEM, [{"role": "user", "content": msg}], DocumentExtraction
    )
    known = {d["id"] for d in docs}
    doc_type = (
        doc_type_hint
        if doc_type_hint in known
        else (ex.doc_type if ex.doc_type in known else "unknown")
    )
    norm_text = _norm(text)
    fields, dropped = {}, []
    for f in FIELDS:
        v = getattr(ex, f)
        if v is None or not str(v).strip():
            continue
        if _norm(v) in norm_text:
            fields[f] = v
        else:
            dropped.append(f)
    return {"doc_type": doc_type, "subject": ex.subject, "fields": fields, "dropped": dropped}


async def check(
    deps: Deps, documents: list[dict[str, Any]], scheme_ids: list[str] | None = None
) -> dict[str, Any]:
    """documents: each either {"text", "doc_type"?, "subject"?} or {"fields", "doc_type", "subject"?}."""
    extracted = []
    for d in documents:
        if d.get("text"):
            e = await extract(deps, d["text"], d.get("doc_type"))
            if d.get("subject"):
                e["subject"] = d["subject"]
        else:
            e = {
                "doc_type": d.get("doc_type") or "unknown",
                "subject": d.get("subject") or "applicant",
                "fields": d.get("fields") or {},
                "dropped": [],
            }
        extracted.append(e)
    res = await deps.tools.call(
        "preflight_check",
        {
            "documents": [{k: e[k] for k in ("doc_type", "subject", "fields")} for e in extracted],
            "scheme_ids": scheme_ids or [],
        },
    )
    return {"extracted": extracted, "preflight": res["preflight"], "notice": res["notice"]}


def format_result(result: dict[str, Any], lang: str) -> str:
    pf = result["preflight"]
    if pf["ready_to_submit"] and not pf["findings"]:
        return i18n.t("doc_ready", lang)
    head = i18n.t("doc_ready", lang) if pf["ready_to_submit"] else i18n.t("doc_not_ready", lang)
    lines = [head] + [f"- [{f['severity']}] {f['message']}" for f in pf["findings"]]
    return "\n".join(lines)


async def run(state: dict[str, Any], deps: Deps) -> dict[str, Any]:
    lang = state.get("language") or "en"
    turn = state.get("turn") or {}
    parts = list(state.get("parts") or [])
    text = turn.get("doc_text")
    if not text or deps.llm is None:
        parts.append(i18n.t("doc_need_text", lang))
        return {"parts": parts}
    new = await extract(deps, text)
    docs = list(state.get("documents") or []) + [new]
    eligible = [d["scheme_id"] for d in (state.get("results") or {}).get("eligible", [])]
    res = await deps.tools.call(
        "preflight_check",
        {
            "documents": [{k: e[k] for k in ("doc_type", "subject", "fields")} for e in docs],
            "scheme_ids": eligible,
        },
    )
    parts.append(format_result({"preflight": res["preflight"]}, lang))
    held = list(state.get("held_documents") or [])
    if new["doc_type"] != "unknown" and new["doc_type"] not in held:
        held.append(new["doc_type"])
    return {
        "documents": docs,
        "preflight": res["preflight"],
        "held_documents": held,
        "parts": parts,
    }
