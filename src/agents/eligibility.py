"""Eligibility agent: asks the MCP server (rule engine) and reports, never decides itself."""

from __future__ import annotations

from typing import Any

from . import i18n
from .deps import Deps


def _line(d: dict[str, Any], lang: str) -> str:
    flag = "" if d["verified"] else " " + i18n.t("unverified", lang)
    return f"- {d['scheme_name']}{flag}"


async def run(state: dict[str, Any], deps: Deps) -> dict[str, Any]:
    profile = state.get("profile") or {}
    held = state.get("held_documents") or []
    lang = state.get("language") or "en"
    res = await deps.tools.call(
        "find_eligible_schemes", {"profile": profile, "held_documents": held}
    )
    nm = (await deps.tools.call("list_near_misses", {"profile": profile}))["near_misses"]
    dl = (await deps.tools.call("list_deadlines", {"profile": profile}))["deadlines"]
    results = {k: res[k] for k in ("eligible", "needs_info", "ineligible", "missing_fields")}

    parts = list(state.get("parts") or [])
    if profile:
        for key in ("eligible", "needs_info", "ineligible"):
            if results[key]:
                parts.append(
                    i18n.t(key, lang) + ":\n" + "\n".join(_line(d, lang) for d in results[key])
                )
        for n in nm:
            parts.append(
                i18n.t(
                    "near_miss", lang, scheme=n["scheme_name"], rule=n["failed_rule"]["explanation"]
                )
            )
        if dl:
            parts.append(
                i18n.t("deadlines", lang) + ":\n" + "\n".join(_deadline_line(x, lang) for x in dl)
            )
        if results["eligible"]:
            parts.append(i18n.t("offer_plan", lang))
    else:
        parts.append(i18n.t("greeting", lang))
    return {"results": results, "near_misses": nm, "deadlines": dl, "parts": parts}


def _deadline_line(x: dict[str, Any], lang: str) -> str:
    """Templated, so the wording can never disagree with the engine's numbers."""
    key = f"deadline_{x['field']}"
    if key not in i18n.T:
        key = "deadline_generic"
    at = int(x["closes_at"]) if float(x["closes_at"]).is_integer() else x["closes_at"]
    years = int(x["years_left"]) if float(x["years_left"]).is_integer() else x["years_left"]
    return "- " + i18n.t(
        key, lang, scheme=x["scheme_name"], at=at, years=years, rule=x["description"]
    )


async def explain_decision(deps: Deps, scheme_id: str, profile: dict[str, Any]) -> dict[str, Any]:
    return (
        await deps.tools.call("explain_decision", {"scheme_id": scheme_id, "profile": profile})
    )["decision"]
