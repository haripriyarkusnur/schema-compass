"""Intake agent: understands the user's message (en/hi/kn), extracts profile fields,
and asks ONLY for fields the engine reports as missing, one or two at a time.

Guards against guessing:
* every LLM-extracted value must quote its evidence from the user's own message;
* values are coerced against the field type published by the MCP server, otherwise
  rejected and asked again.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from typing import Any

from schemegraph.llm import LLMUnavailable

from . import i18n
from .deps import Deps
from .fields import CoercionError, apply_updates, coerce
from .schemas import TurnExtraction

MAX_QUESTIONS = 2

EXPLAIN_WORDS = ("why", "क्यों", "ಯಾಕೆ", "ಏಕೆ", "explain")
PLAN_WORDS = ("plan", "checklist", "steps", "प्लान", "ಪ್ಲಾನ್", "next step")
DOC_WORDS = (
    "aadhaar",
    "date of birth",
    "dob",
    "passbook",
    "account no",
    "ifsc",
    "birth certificate",
    "document:",
)

SYSTEM = """You are the intake assistant of an Indian welfare-scheme helper. You ONLY
extract facts; a separate rule engine decides eligibility.

Rules:
- Extract a profile value only when the user explicitly states it. Never infer
  (e.g. do not infer income-tax status from a job title, or age from a life event).
- `evidence` must be the exact words from the user's latest message that state the
  value (copy them; keep the original script, e.g. Devanagari or Kannada).
- A short answer like "yes", "35" or "हाँ" answers the pending question(s) listed.
- Field ids, document ids and scheme ids must come from the lists given.
- intent: eligibility (giving info / asking what they can get), plan (wants steps or a
  checklist), documents (pasted document text / wants documents checked), explain
  (asks why / how a rule works), other (irrelevant topics like weather, sports, entertainment,
  politics, personal advice, jokes, greetings, small talk - these should NOT be processed).
- language: the language the user is writing in (en, hi or kn; Hinglish counts as hi).

IMPORTANT: If the message is clearly about topics unrelated to welfare schemes (weather,
sports, entertainment, politics, general knowledge, personal advice, jokes, casual chat),
set intent to "other". The system will respond that it only answers welfare scheme questions."""


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", str(s)).strip().casefold()


def keyword_intent(message: str) -> str:
    m = message.casefold()
    if any(w in m for w in DOC_WORDS) and len(m) > 60:
        return "documents"
    if any(w in m for w in EXPLAIN_WORDS):
        return "explain"
    if any(w in m for w in PLAN_WORDS):
        return "plan"
    return "eligibility"


def parse_structured(message: str, fields: dict[str, Any]) -> dict[str, Any]:
    """Deterministic parser for `field=value` pairs or a JSON object (no-LLM mode)."""
    s = message.strip()
    if s.startswith("{"):
        try:
            data = json.loads(s)
            return {k: v for k, v in data.items() if k in fields}
        except json.JSONDecodeError:
            pass
    out = {}
    for m in re.finditer(r"([a-z_]+)\s*[=:]\s*([^,;\n]+)", s):
        if m.group(1) in fields:
            out[m.group(1)] = m.group(2).strip()
    return out


async def understand(state: dict[str, Any], deps: Deps) -> dict[str, Any]:
    turn = dict(state.get("turn") or {})
    message: str = turn.get("message") or ""
    fields = await deps.fields()
    lang = state.get("language") or "en"
    pending: list[str] = state.get("asked_fields") or []
    notes: list[str] = []
    evidence: dict[str, str] = {}  # field -> the user's own words that state it

    updates: dict[str, Any] = dict(turn.get("answers") or {})
    held = list(state.get("held_documents") or [])
    enrolled = list(state.get("enrolled_schemes") or [])
    intent = "eligibility"
    scheme_ids: list[str] = []
    question = None

    if message.strip():
        ex: TurnExtraction | None = None
        if deps.llm is not None:
            schemes = await deps.schemes()
            docs = await deps.documents()
            context = {
                "fields": [
                    {
                        "id": f["id"],
                        "type": f["type"],
                        "description": f["description"],
                        "choices": f.get("choices"),
                    }
                    for f in fields.values()
                ],
                "documents": [{"id": d["id"], "name": d["name"]} for d in docs],
                "schemes": [{"id": s["id"], "name": s["name"]} for s in schemes],
                "pending_questions": [
                    {"field": f, "question": i18n.question_for(fields[f], lang)}
                    for f in pending
                    if f in fields
                ],
            }
            history = (state.get("messages") or [])[-6:]
            msgs = [
                {
                    "role": "user",
                    "content": (
                        f"Context:\n{json.dumps(context, ensure_ascii=False)}\n\n"
                        f"Recent conversation:\n{json.dumps(history, ensure_ascii=False)}\n\n"
                        f"Latest user message:\n{message}"
                    ),
                }
            ]
            try:
                ex = await deps.llm_json(SYSTEM, msgs, TurnExtraction)
            except LLMUnavailable:
                ex = None  # limit reached or model down: use the no-model parser below
        if ex is not None:
            intent, lang = ex.intent, ex.language if not turn.get("language_locked") else lang
            scheme_ids = ex.scheme_ids
            question = ex.question
            norm_msg = _norm(message)
            for fv in ex.profile_updates:
                if fv.evidence and _norm(fv.evidence) in norm_msg:
                    updates.setdefault(fv.field, fv.value)
                    evidence.setdefault(fv.field, fv.evidence)
                else:
                    notes.append(f"dropped {fv.field}: evidence not found in message")
            doc_ids = {d["id"] for d in docs}
            held += [d for d in ex.held_documents if d in doc_ids and d not in held]
            known_schemes = {s["id"] for s in schemes}
            enrolled += [s for s in ex.enrolled_schemes if s in known_schemes and s not in enrolled]
            scheme_ids = [s for s in scheme_ids if s in known_schemes]
        else:
            parsed = parse_structured(message, fields)
            if not parsed and len(pending) == 1:
                try:
                    parsed = {pending[0]: coerce(fields[pending[0]], message)}
                except CoercionError:
                    parsed = {}
            for k, v in parsed.items():
                updates.setdefault(k, v)
            intent = keyword_intent(message) if not parsed else "eligibility"
            if not parsed and intent == "eligibility" and not turn.get("answers"):
                notes.append("no_llm")
            question = message

    profile, rejected = apply_updates(fields, state.get("profile") or {}, updates)
    if intent == "documents":
        turn["doc_text"] = message
    if intent == "explain" and not scheme_ids:
        # Fall back to schemes named in the message.
        lowered = message.casefold()
        scheme_ids = [
            s["id"]
            for s in await deps.schemes()
            if s["id"] in lowered or s["name"].casefold() in lowered
        ]
    turn.update(
        intent=intent,
        scheme_ids=scheme_ids,
        question=question,
        rejected=rejected,
        notes=notes,
        evidence=evidence,
    )
    return {
        "profile": profile,
        "held_documents": held,
        "enrolled_schemes": enrolled,
        "language": lang,
        "turn": turn,
    }


def rank_missing_fields(results: dict[str, Any]) -> list[str]:
    """Fields that unblock the most needs_info schemes first (ties: first appearance)."""
    counts: Counter[str] = Counter()
    order: dict[str, int] = {}
    for d in results.get("needs_info", []):
        for f in d["missing_fields"]:
            counts[f] += 1
            order.setdefault(f, len(order))
    return sorted(counts, key=lambda f: (-counts[f], order[f]))


async def ask(state: dict[str, Any], deps: Deps) -> dict[str, Any]:
    """Pick the next 1-2 questions from the engine's missing fields."""
    results = state.get("results") or {}
    fields = await deps.fields()
    lang = state.get("language") or "en"
    turn = state.get("turn") or {}
    rejected = turn.get("rejected") or {}
    ranked = [f for f in rejected if f in fields] + [
        f for f in rank_missing_fields(results) if f not in rejected
    ]
    chosen = ranked[:MAX_QUESTIONS]
    questions = [
        {
            "field": f,
            "question": i18n.question_for(fields[f], lang),
            "type": fields[f]["type"],
            "choices": fields[f].get("choices"),
        }
        for f in chosen
    ]
    parts = list(state.get("parts") or [])
    for f in rejected:
        parts.append(i18n.t("rejected", lang, field=f))
    if "no_llm" in (turn.get("notes") or []):
        parts.append(i18n.t("no_llm", lang))
    if questions:
        parts.append(
            i18n.t("ask_intro", lang) + "\n" + "\n".join(f"- {q['question']}" for q in questions)
        )
    return {"questions": questions, "asked_fields": chosen, "parts": parts}
