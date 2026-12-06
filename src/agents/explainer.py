"""Explainer agent: answers "why" questions from official sources (RAG) with citations,
plus the rule-engine trace for this user's decision. Refuses rather than guesses."""

from __future__ import annotations

from typing import Any

from . import i18n
from .deps import Deps


async def run(state: dict[str, Any], deps: Deps) -> dict[str, Any]:
    lang = state.get("language") or "en"
    turn = state.get("turn") or {}
    parts = list(state.get("parts") or [])
    scheme_ids = turn.get("scheme_ids") or []
    if not scheme_ids:
        parts.append(i18n.t("which_scheme", lang))
        return {"parts": parts, "explanation": None}
    sid = scheme_ids[0]
    question = turn.get("question") or turn.get("message") or ""

    # The rule engine's own trace answers "why am I (not) eligible" deterministically.
    decision = (
        await deps.tools.call(
            "explain_decision", {"scheme_id": sid, "profile": state.get("profile") or {}}
        )
    ).get("decision")
    if decision:
        lines = [f"{decision['scheme_name']}: {decision['status']}"]
        lines += [f"- {r['explanation']} [source: {r['source']['url']}]" for r in decision["trace"]]
        parts.append("\n".join(lines))

    rag = await deps.tools.call("explain_with_sources", {"question": question, "scheme_id": sid})
    answer = rag.get("answer")
    if answer:
        text = answer["answer"]
        if answer["citations"]:
            text += "\n" + "\n".join(
                f"[{c['index']}] {c['url']} ({c['section']})" for c in answer["citations"]
            )
        parts.append(text)
    elif rag.get("error"):
        parts.append(f"(Source search unavailable: {rag['error']})")
    return {"parts": parts, "explanation": {"decision": decision, "rag": answer}}
