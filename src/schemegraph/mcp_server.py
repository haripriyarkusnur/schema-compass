"""MCP server exposing the scheme knowledge graph (FastMCP over stdio).

Run:  python -m schemegraph.mcp_server
Env:  SCHEME_DATA_DIR  data folder (default: ./data)
      GRAPH_BACKEND    memory | neo4j (default memory)

Every response carries a ``notice``: the data may be incomplete; check each
scheme's ``verified`` flag and confirm with the issuing office.
"""

from __future__ import annotations

import logging
from functools import lru_cache
from typing import Any

from mcp.server.fastmcp import FastMCP

from . import engine
from .diagnose import diagnose
from .household import Household, check_household
from .kb import KnowledgeBase, UnknownIdError, load_kb
from .loader import Catalog, load_catalog
from .preflight import DocumentInput, preflight

NOTICE = (
    "Information may be incomplete or out of date. Check each scheme's `verified` flag "
    "(unverified rules have not been checked against official sources) and confirm with "
    "the issuing office before applying."
)

log = logging.getLogger("scheme-compass.mcp")
mcp = FastMCP("scheme-compass")


@lru_cache(maxsize=1)
def get_kb() -> KnowledgeBase:
    return load_kb()


@lru_cache(maxsize=1)
def get_catalog() -> Catalog:
    """The YAML catalog, for data that is not in the graph (failure causes)."""
    return load_catalog()


def reset_kb() -> None:
    get_kb.cache_clear()
    get_catalog.cache_clear()


def _ok(**payload: Any) -> dict[str, Any]:
    return {"notice": NOTICE, **payload}


def _err(message: str) -> dict[str, Any]:
    return {"notice": NOTICE, "error": message}


def _dump(obj: Any) -> Any:
    if hasattr(obj, "model_dump"):
        return obj.model_dump(mode="json")
    if isinstance(obj, list):
        return [_dump(x) for x in obj]
    if isinstance(obj, dict):
        return {k: _dump(v) for k, v in obj.items()}
    return obj


def _scheme_summary(s) -> dict[str, Any]:
    return {
        "id": s.id,
        "name": s.name,
        "level": s.level,
        "state": s.state,
        "benefit": s.benefit,
        "verified": s.verified,
        "last_checked": s.last_checked.isoformat() if s.last_checked else None,
        "source": s.source.model_dump(),
    }


def _field_questions(kb: KnowledgeBase, field_ids: list[str]) -> list[dict[str, Any]]:
    specs = {f.id: f for f in kb.list_fields()}
    out = []
    for fid in field_ids:
        spec = specs.get(fid)
        out.append(
            {
                "id": fid,
                "type": spec.type,
                "description": spec.description,
                "choices": spec.choices,
                "question": spec.question,
                "scope": spec.scope,
                "derived": spec.derive is not None,
            }
            if spec
            else {"id": fid, "type": None, "description": fid, "choices": None, "question": {}}
        )
    return out


# --------------------------------------------------------------------------- tools


@mcp.tool()
def list_schemes(level: str | None = None, state: str | None = None) -> dict[str, Any]:
    """List schemes in the knowledge base, optionally filtered by level (central/state) and state."""
    schemes = get_kb().list_schemes()
    if level:
        schemes = [s for s in schemes if s.level == level]
    if state:
        schemes = [
            s
            for s in schemes
            if s.level == "central" or (s.state or "").casefold() == state.casefold()
        ]
    return _ok(schemes=[_scheme_summary(s) for s in schemes])


@mcp.tool()
def get_scheme(scheme_id: str) -> dict[str, Any]:
    """Full scheme record: rules with sources, required documents, prerequisites, conflicts."""
    try:
        return _ok(scheme=get_kb().get_scheme(scheme_id).model_dump(mode="json"))
    except UnknownIdError as e:
        return _err(str(e))


@mcp.tool()
def list_fields(field_ids: list[str] | None = None) -> dict[str, Any]:
    """Describe profile fields (type, choices and the question to ask in en/hi/kn)."""
    kb = get_kb()
    ids = field_ids or [f.id for f in kb.list_fields()]
    return _ok(fields=_field_questions(kb, ids))


@mcp.tool()
def list_documents() -> dict[str, Any]:
    """Known document types, their issuing office, the documents they require and their fields."""
    kb = get_kb()
    ids: set[str] = set()
    for s in kb.list_schemes():
        ids |= kb.document_closure(s.required_documents)
    docs = []
    for d in sorted(ids):
        doc = kb.get_document(d)
        docs.append({**doc.model_dump(), "issued_by_name": kb.get_office(doc.issued_by).name})
    return _ok(documents=docs)


@mcp.tool()
def find_eligible_schemes(
    profile: dict[str, Any], held_documents: list[str] | None = None
) -> dict[str, Any]:
    """Evaluate every scheme against a profile. Unknown fields are reported, never guessed.

    Returns schemes grouped as eligible / needs_info / ineligible, plus `missing_fields`
    (with questions) that would let needs_info schemes be decided.
    """
    kb = get_kb()
    decisions = engine.evaluate_all(kb, profile, held_documents or [])
    groups = engine.group_by_status(decisions)
    missing = engine.missing_fields(decisions)
    return _ok(
        eligible=_dump(groups["eligible"]),
        needs_info=_dump(groups["needs_info"]),
        ineligible=_dump(groups["ineligible"]),
        missing_fields=_field_questions(kb, missing),
    )


@mcp.tool()
def explain_decision(
    scheme_id: str, profile: dict[str, Any], held_documents: list[str] | None = None
) -> dict[str, Any]:
    """Rule-by-rule trace for one scheme, with the source of each rule."""
    try:
        d = engine.evaluate(get_kb(), scheme_id, profile, held_documents or [])
    except UnknownIdError as e:
        return _err(str(e))
    return _ok(decision=_dump(d))


@mcp.tool()
def list_near_misses(profile: dict[str, Any]) -> dict[str, Any]:
    """Schemes the profile fails by exactly one rule; `fixable` marks ones the user can change."""
    return _ok(near_misses=_dump(engine.near_misses(get_kb(), profile)))


@mcp.tool()
def list_deadlines(profile: dict[str, Any]) -> dict[str, Any]:
    """Eligibility windows that close with time (e.g. a maximum joining age), soonest first.

    Derived only from upper-bound rules on age-like fields that currently pass. Schemes the
    profile is ruled out of, and unknown values, produce no deadline.
    """
    return _ok(deadlines=_dump(engine.deadlines(get_kb(), profile)))


@mcp.tool()
def check_household_eligibility(household: dict[str, Any]) -> dict[str, Any]:
    """Check every member of a household at once.

    household: {"members": [{"id", "name", "relation" (self/spouse/son/daughter/father/
    mother/other), "profile": {...}}], "shared": {household-level answers},
    "held_documents": {member_id: [doc ids]}}.
    Returns each member's schemes, deadlines and plan; family-level schemes (one
    application per family) with who can apply; and the questions still open, each
    attributed to a member or to the household. Unknown answers are asked, never guessed.
    """
    try:
        hh = Household.model_validate(household)
    except ValueError as e:
        return _err(f"invalid household: {e}")
    return _ok(result=_dump(check_household(get_kb(), hh)))


@mcp.tool()
def get_prerequisites(scheme_id: str) -> dict[str, Any]:
    """Prerequisite schemes (transitive) and required documents (transitive, in dependency order)."""
    kb = get_kb()
    try:
        s = kb.get_scheme(scheme_id)
    except UnknownIdError as e:
        return _err(str(e))
    prereqs = sorted(kb.prerequisite_closure([scheme_id]) - {scheme_id})
    docs = engine.order_documents(kb, kb.document_closure(s.required_documents))
    return _ok(
        scheme_id=scheme_id,
        prerequisite_schemes=[_scheme_summary(kb.get_scheme(p)) for p in prereqs],
        documents=[
            {
                "id": d,
                "name": kb.get_document(d).name,
                "issued_by": kb.get_office(kb.get_document(d).issued_by).name,
                "requires_documents": kb.get_document(d).requires_documents,
            }
            for d in docs
        ],
    )


@mcp.tool()
def plan_application_path(
    scheme_ids: list[str],
    held_documents: list[str] | None = None,
    enrolled_schemes: list[str] | None = None,
) -> dict[str, Any]:
    """Ordered checklist: obtain documents (dependency order), enroll prerequisites, then apply."""
    try:
        p = engine.plan(get_kb(), scheme_ids, held_documents or [], enrolled_schemes or [])
    except UnknownIdError as e:
        return _err(str(e))
    return _ok(plan=_dump(p))


@mcp.tool()
def preflight_check(
    documents: list[dict[str, Any]], scheme_ids: list[str] | None = None
) -> dict[str, Any]:
    """Cross-check fields extracted from documents (name, dob, gender, address).

    Each document: {"doc_type": "aadhaar", "subject": "applicant", "fields": {"name": ..., "dob": ...}}.
    With scheme_ids, also reports required documents that were not provided.
    """
    try:
        inputs = [DocumentInput.model_validate(d) for d in documents]
        result = preflight(inputs, kb=get_kb(), scheme_ids=scheme_ids or None)
    except (UnknownIdError, ValueError) as e:
        return _err(str(e))
    return _ok(preflight=_dump(result))


@mcp.tool()
def diagnose_problem(
    message: str, scheme_id: str | None = None, language: str = "en"
) -> dict[str, Any]:
    """Match a rejection / payment-failure status message to known causes and fixes.

    Deterministic phrase matching against the failure catalog (no LLM). Returns
    `recognized: false` with no matches rather than guessing. Each match lists the
    phrases that matched, ordered fix steps (with the office to visit) and its source.
    """
    if not message.strip():
        return _err("message is empty")
    cat = get_catalog()
    if scheme_id and scheme_id not in cat.schemes:
        return _err(f"unknown scheme {scheme_id!r}")
    return _ok(diagnosis=_dump(diagnose(cat, message, scheme_id, language)))


@mcp.tool()
def check_message_for_scam(message: str, language: str = "en") -> dict[str, Any]:
    """Look for fraud warning signs in a message, call script or link (OTP/PIN requests,
    fees, remote-access apps, look-alike links ...). Deterministic; every sign comes with
    the words or link that triggered it. `risk: none_found` does NOT mean safe."""
    if not message.strip():
        return _err("message is empty")
    from .scam import check_message

    try:
        return _ok(check=_dump(check_message(get_catalog(), message[:4000], language)))
    except ValueError as e:
        return _err(str(e))


@mcp.tool()
def list_report_channels(use_for: str | None = None, language: str = "en") -> dict[str, Any]:
    """Official places to report fraud or send a grievance (CPGRAMS, 1930 ...).
    `use_for`: "scam" or a complaint kind such as "payment_not_received"."""
    out = [
        {
            "id": c.id,
            "name": c.name.get(language) or c.name["en"],
            "how": c.how.get(language) or c.how["en"],
            "url": c.url,
            "phone": c.phone,
            "use_for": c.use_for,
            "verified": c.verified,
        }
        for c in get_catalog().channels.values()
        if use_for is None or use_for in c.use_for
    ]
    return _ok(channels=out)


@mcp.tool()
def get_offline_bundle() -> dict[str, Any]:
    """Everything the app needs to check eligibility and messages without a connection:
    schemes with their rules, fields with questions, documents, scam signs and report
    channels, plus a version hash. The app re-downloads it when the version changes."""
    import hashlib
    import json

    cat = get_catalog()
    bundle = {
        "schemes": _dump(list(cat.schemes.values())),
        "fields": _dump(list(cat.fields.values())),
        "documents": [
            {"id": d.id, "name": d.name, "requires_documents": d.requires_documents}
            for d in cat.documents.values()
        ],
        "scams": _dump(cat.scams) if cat.scams else None,
        "channels": _dump(list(cat.channels.values())),
    }
    raw = json.dumps(bundle, sort_keys=True, ensure_ascii=False).encode()
    return _ok(version=hashlib.sha256(raw).hexdigest()[:16], bundle=bundle)


@mcp.tool()
def list_failure_causes(language: str = "en") -> dict[str, Any]:
    """Known rejection / payment-failure causes (id, title, stage, schemes, verified)."""
    return _ok(
        causes=[
            {
                "id": c.id,
                "title": c.title.get(language) or c.title["en"],
                "stage": c.stage,
                "applies_to": c.applies_to,
                "verified": c.verified,
            }
            for c in get_catalog().failures.values()
        ]
    )


@mcp.tool()
def explain_with_sources(question: str, scheme_id: str, language: str = "en") -> dict[str, Any]:
    """Answer a 'why' question about a scheme from indexed official sources, with citations.

    Refuses when nothing relevant is retrieved. Never decides eligibility.
    """
    try:
        from .rag import explain_with_sources as rag_explain
    except ImportError as e:  # chromadb not installed
        return _err(f"RAG is not available: {e}")
    try:
        return _ok(answer=_dump(rag_explain(question, scheme_id, language=language)))
    except Exception as e:  # noqa: BLE001 - surface index/LLM problems to the caller
        log.exception("explain_with_sources failed")
        return _err(f"RAG failed: {e}")


TOOL_NAMES = [
    "list_schemes",
    "get_scheme",
    "list_fields",
    "list_documents",
    "find_eligible_schemes",
    "explain_decision",
    "list_near_misses",
    "list_deadlines",
    "check_household_eligibility",
    "get_prerequisites",
    "plan_application_path",
    "preflight_check",
    "diagnose_problem",
    "list_failure_causes",
    "explain_with_sources",
    "check_message_for_scam",
    "list_report_channels",
    "get_offline_bundle",
]


def _preload_rag() -> None:
    """Import Chroma (and numpy) before the stdio server starts its threads.

    On Windows, numpy's first import (DLL load) can deadlock when it happens inside a
    tool call while the server's I/O threads are running, which hangs explain_with_sources.
    """
    try:
        import chromadb  # noqa: F401

        from .rag import explain  # noqa: F401
    except ImportError:  # RAG extra not installed: the tool reports it
        pass


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    _preload_rag()
    mcp.run()  # stdio transport


if __name__ == "__main__":
    main()
