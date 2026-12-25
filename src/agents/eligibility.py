"""Eligibility agent: asks the MCP server (rule engine) and reports, never decides itself."""

from __future__ import annotations

import re
from typing import Any

from . import i18n
from .deps import Deps


def _short(name: str) -> str:
    """ "Atal Pension Yojana (APY)" -> "APY": lists stay readable with many schemes."""
    m = re.search(r"\(([^()]+)\)\s*$", name)
    return m.group(1) if m else name


def _rule_text(explanation: str) -> str:
    """ "Does not meet: Applicant has X (your x: no; required: yes)." -> "Applicant has X"."""
    text = re.sub(r"^[^:]{0,40}:\s*", "", explanation.strip())
    return re.sub(r"\s*\(your [^)]*\)\.?$", "", text).rstrip(".")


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
        # Eligible schemes are listed in full; the rest are summarised so the reply stays
        # short with many schemes. The Results tab has every decision with its rules.
        if results["eligible"]:
            parts.append(
                i18n.t("eligible", lang)
                + ":\n"
                + "\n".join(f"- {d['scheme_name']}" for d in results["eligible"])
            )
        if results["needs_info"]:
            names = ", ".join(_short(d["scheme_name"]) for d in results["needs_info"])
            parts.append(i18n.t("needs_info", lang) + ": " + names)
        if results["ineligible"]:
            parts.append(i18n.t("ineligible_count", lang, n=len(results["ineligible"])))
        # Near misses a person can act on, grouped by the one thing that would fix them.
        groups: dict[str, tuple[str, list[str]]] = {}  # field -> (rule wording, schemes)
        for n in nm:
            if n["fixable"]:
                r = n["failed_rule"]
                rule, schemes = groups.setdefault(r["field"], (_rule_text(r["explanation"]), []))
                schemes.append(_short(n["scheme_name"]))
        for rule, schemes in groups.values():
            parts.append(i18n.t("near_miss_group", lang, rule=rule, schemes=", ".join(schemes)))
        shown = results["eligible"] + results["needs_info"]
        if any(not d["verified"] for d in shown):
            parts.append(i18n.t("unverified_once", lang))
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
