"""Planner agent: turns the eligible schemes into an ordered checklist via plan_application_path."""

from __future__ import annotations

from typing import Any

from . import i18n
from .deps import Deps


def format_plan(plan: dict[str, Any], lang: str) -> str:
    lines = [i18n.t("plan_header", lang)]
    for s in plan["steps"]:
        if s["kind"] == "obtain_document":
            text = i18n.t("step_doc", lang, name=s["name"], office=s["issued_by"])
        elif s["kind"] == "enroll_prerequisite":
            text = i18n.t("step_prereq", lang, name=s["name"])
        else:
            text = i18n.t("step_apply", lang, name=s["name"])
            if s.get("verified") is False:
                text += " " + i18n.t("unverified", lang)
        lines.append(f"{s['order']}. {text}")
    for c in plan.get("conflicts", []):
        lines.append(i18n.t("conflict", lang, msg=c["message"]))
    return "\n".join(lines)


async def run(state: dict[str, Any], deps: Deps) -> dict[str, Any]:
    lang = state.get("language") or "en"
    turn = state.get("turn") or {}
    results = state.get("results") or {}
    eligible = [d["scheme_id"] for d in results.get("eligible", [])]
    # Only plan for schemes the engine says are eligible; named ones are a filter.
    requested = [s for s in turn.get("scheme_ids") or [] if s in eligible]
    targets = requested or eligible
    parts = list(state.get("parts") or [])
    if not targets:
        parts.append(i18n.t("plan_empty", lang))
        return {"plan": None, "parts": parts}
    res = await deps.tools.call(
        "plan_application_path",
        {
            "scheme_ids": targets,
            "held_documents": state.get("held_documents") or [],
            "enrolled_schemes": state.get("enrolled_schemes") or [],
        },
    )
    parts.append(format_plan(res["plan"], lang))
    return {"plan": res["plan"], "parts": parts}
