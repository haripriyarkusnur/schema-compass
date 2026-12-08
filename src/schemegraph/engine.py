"""Deterministic eligibility engine.

Eligibility is decided here and only here: by evaluating each scheme's rules
against a user profile. Missing profile values are ``unknown`` and never guessed.
"""

from __future__ import annotations

import math
from collections import deque
from collections.abc import Iterable, Sequence
from typing import Any

import networkx as nx

from .kb import KnowledgeBase
from .models import (
    BOOL_OPS,
    Conflict,
    Deadline,
    Decision,
    NearMiss,
    Outcome,
    Plan,
    PlanStep,
    Profile,
    Rule,
    RuleResult,
    Scheme,
    Status,
)

# --------------------------------------------------------------------------- rules


def _fmt(v: Any) -> str:
    if isinstance(v, bool):
        return "yes" if v else "no"
    if isinstance(v, list):
        return ", ".join(_fmt(x) for x in v)
    return str(v)


_OP_TEXT = {
    "eq": "equal to {v}",
    "ne": "anything other than {v}",
    "in": "one of: {v}",
    "not_in": "none of: {v}",
    "lt": "less than {v}",
    "lte": "at most {v}",
    "gt": "more than {v}",
    "gte": "at least {v}",
    "is_true": "yes",
    "is_false": "no",
}


def describe_requirement(rule: Rule) -> str:
    return _OP_TEXT[rule.op].format(v=_fmt(rule.value))


def _as_number(v: Any) -> float | None:
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, str):
        try:
            return float(v.strip())
        except ValueError:
            return None
    return None


def _norm(v: Any) -> Any:
    return v.strip().casefold() if isinstance(v, str) else v


def _compare(rule: Rule, actual: Any) -> bool | None:
    """True/False for pass/fail, None when the value cannot be interpreted."""
    op = rule.op
    if op in BOOL_OPS:
        if not isinstance(actual, bool):
            return None
        return actual if op == "is_true" else not actual
    if op in {"lt", "lte", "gt", "gte"}:
        a, b = _as_number(actual), float(rule.value)
        if a is None:
            return None
        return {"lt": a < b, "lte": a <= b, "gt": a > b, "gte": a >= b}[op]
    if op in {"in", "not_in"}:
        member = _norm(actual) in [_norm(x) for x in rule.value]
        return member if op == "in" else not member
    # eq / ne
    expected = rule.value
    if isinstance(expected, (int, float)) and not isinstance(expected, bool):
        a = _as_number(actual)
        if a is None:
            return None
        same = a == float(expected)
    else:
        if isinstance(expected, bool) and not isinstance(actual, bool):
            return None
        same = _norm(actual) == _norm(expected)
    return same if op == "eq" else not same


def eval_rule(rule: Rule, profile: Profile) -> RuleResult:
    actual = profile.get(rule.field)
    base = dict(
        rule_id=rule.id,
        field=rule.field,
        op=rule.op,
        expected=rule.value,
        actual=actual,
        fixable=rule.fixable,
        source=rule.source,
    )
    if actual is None or (isinstance(actual, str) and not actual.strip()):
        return RuleResult(
            **base,
            outcome=Outcome.UNKNOWN,
            explanation=f"Unknown: we need your '{rule.field}' to check: {rule.description}",
        )
    verdict = _compare(rule, actual)
    if verdict is None:
        return RuleResult(
            **base,
            outcome=Outcome.UNKNOWN,
            explanation=(
                f"Unknown: could not interpret '{rule.field}' = {actual!r} "
                f"(expected {describe_requirement(rule)}). Please re-check it."
            ),
        )
    if verdict:
        return RuleResult(
            **base,
            outcome=Outcome.PASS,
            explanation=f"Meets: {rule.description} (your {rule.field}: {_fmt(actual)}).",
        )
    return RuleResult(
        **base,
        outcome=Outcome.FAIL,
        explanation=(
            f"Does not meet: {rule.description} (your {rule.field}: {_fmt(actual)}; "
            f"required: {describe_requirement(rule)})."
        ),
    )


Members = Sequence[tuple[str, Profile]]  # (member name, member profile)


def eval_rule_every_member(rule: Rule, members: Members) -> RuleResult:
    """An ``every_member`` rule over a household: any member failing fails it; otherwise
    any member unknown makes it unknown (and names them); otherwise it passes."""
    per = [(name, eval_rule(rule, p)) for name, p in members]
    failed = [n for n, r in per if r.outcome is Outcome.FAIL]
    unknown = [n for n, r in per if r.outcome is Outcome.UNKNOWN]
    base = dict(
        rule_id=rule.id,
        field=rule.field,
        op=rule.op,
        expected=rule.value,
        actual={n: p.get(rule.field) for n, p in members},
        fixable=rule.fixable,
        source=rule.source,
        members_failed=failed,
        members_unknown=unknown,
    )
    if failed:
        return RuleResult(
            **base,
            outcome=Outcome.FAIL,
            explanation=(
                f"Does not meet: {rule.description} (not met for: {', '.join(failed)}; "
                f"required for every household member: {describe_requirement(rule)})."
            ),
        )
    if unknown:
        return RuleResult(
            **base,
            outcome=Outcome.UNKNOWN,
            explanation=(
                f"Unknown: we need '{rule.field}' for {', '.join(unknown)} to check: "
                f"{rule.description}"
            ),
        )
    return RuleResult(
        **base,
        outcome=Outcome.PASS,
        explanation=f"Meets: {rule.description} (checked for every household member).",
    )


# --------------------------------------------------------------------------- documents


def needed_documents(kb: KnowledgeBase, roots: Iterable[str], held: Iterable[str] = ()) -> set[str]:
    """Documents reachable from ``roots`` via REQUIRES_DOC, not descending past held ones.

    A held document's own prerequisites are not needed again for it.
    """
    held_set = set(held)
    out: set[str] = set()
    queue = deque(r for r in roots if r not in held_set)
    while queue:
        d = queue.popleft()
        if d in out:
            continue
        out.add(d)
        for dep in kb.get_document(d).requires_documents:
            if dep not in held_set and dep not in out:
                queue.append(dep)
    return out


def order_documents(kb: KnowledgeBase, doc_ids: set[str]) -> list[str]:
    """Dependency order (a document after everything it requires), ties broken by id."""
    g = nx.DiGraph()
    g.add_nodes_from(doc_ids)
    for d, deps in kb.document_dependencies(doc_ids).items():
        for dep in deps:
            if dep in doc_ids:
                g.add_edge(dep, d)
    return list(nx.lexicographical_topological_sort(g))


# --------------------------------------------------------------------------- decisions


def evaluate(
    kb: KnowledgeBase,
    scheme: Scheme | str,
    profile: Profile,
    held_documents: Iterable[str] = (),
    household: Members | None = None,
) -> Decision:
    """Decide one scheme for one applicant.

    With ``household`` (every member's profile), ``every_member`` rules are checked
    across all members; without it they are checked on the applicant alone.
    """
    if isinstance(scheme, str):
        scheme = kb.get_scheme(scheme)
    trace = [
        eval_rule_every_member(r, household)
        if household is not None and r.applies_to == "every_member"
        else eval_rule(r, profile)
        for r in scheme.rules
    ]
    failed = [t for t in trace if t.outcome is Outcome.FAIL]
    unknown = [t for t in trace if t.outcome is Outcome.UNKNOWN]
    if failed:
        status = Status.INELIGIBLE
    elif unknown:
        status = Status.NEEDS_INFO
    else:
        status = Status.ELIGIBLE
    missing_fields = list(dict.fromkeys(t.field for t in unknown))
    docs = needed_documents(kb, scheme.required_documents, held_documents)
    return Decision(
        scheme_id=scheme.id,
        scheme_name=scheme.name,
        status=status,
        verified=scheme.verified,
        benefit=scheme.benefit,
        failed_rules=failed,
        missing_fields=missing_fields,
        missing_documents=order_documents(kb, docs),
        trace=trace,
        source=scheme.source,
    )


def evaluate_all(
    kb: KnowledgeBase,
    profile: Profile,
    held_documents: Iterable[str] = (),
    scheme_ids: Iterable[str] | None = None,
) -> list[Decision]:
    held = list(held_documents)
    schemes = (
        [kb.get_scheme(s) for s in scheme_ids] if scheme_ids is not None else kb.list_schemes()
    )
    return [evaluate(kb, s, profile, held) for s in schemes]


def find_eligible(
    kb: KnowledgeBase, profile: Profile, held_documents: Iterable[str] = ()
) -> list[Decision]:
    return [d for d in evaluate_all(kb, profile, held_documents) if d.status is Status.ELIGIBLE]


def group_by_status(decisions: list[Decision]) -> dict[str, list[Decision]]:
    groups: dict[str, list[Decision]] = {s.value: [] for s in Status}
    for d in decisions:
        groups[d.status.value].append(d)
    return groups


def missing_fields(decisions: list[Decision]) -> list[str]:
    """Fields that would move at least one needs_info scheme to a decision."""
    seen: dict[str, None] = {}
    for d in decisions:
        if d.status is Status.NEEDS_INFO:
            for f in d.missing_fields:
                seen.setdefault(f, None)
    return list(seen)


def near_misses(kb: KnowledgeBase, profile: Profile) -> list[NearMiss]:
    """Schemes that fail exactly one rule."""
    out = []
    for d in evaluate_all(kb, profile):
        if len(d.failed_rules) == 1:
            rule = d.failed_rules[0]
            out.append(
                NearMiss(
                    scheme_id=d.scheme_id,
                    scheme_name=d.scheme_name,
                    failed_rule=rule,
                    fixable=rule.fixable,
                    unknown_fields=d.missing_fields,
                )
            )
    return out


URGENT_YEARS = 1
SOON_YEARS = 3


def _closes_at(rule: Rule) -> float:
    """First whole value at which an upper-bound rule stops passing."""
    v = float(rule.value)
    if rule.op == "lte":
        return math.floor(v) + 1
    return float(math.ceil(v))  # lt


def deadlines(
    kb: KnowledgeBase, profile: Profile, decisions: list[Decision] | None = None
) -> list[Deadline]:
    """Windows that close as time passes, for schemes the profile is not ruled out of.

    Only upper-bound rules (``lt``/``lte``) on fields marked ``increases_yearly`` count,
    and only when the rule currently passes. Unknown values produce no deadline.
    """
    yearly = {f.id for f in kb.list_fields() if f.increases_yearly}
    if not yearly:
        return []
    if decisions is None:
        decisions = evaluate_all(kb, profile)
    out: list[Deadline] = []
    for d in decisions:
        if d.status is Status.INELIGIBLE:
            continue
        scheme = kb.get_scheme(d.scheme_id)
        for r in scheme.rules:
            if r.field not in yearly or r.op not in {"lt", "lte"}:
                continue
            res = next(t for t in d.trace if t.rule_id == r.id)
            current = _as_number(profile.get(r.field))
            if res.outcome is not Outcome.PASS or current is None:
                continue
            closes = _closes_at(r)
            left = closes - current
            if left <= 0:
                continue
            urgency = (
                "urgent" if left <= URGENT_YEARS else "soon" if left <= SOON_YEARS else "later"
            )
            out.append(
                Deadline(
                    scheme_id=d.scheme_id,
                    scheme_name=d.scheme_name,
                    rule_id=r.id,
                    field=r.field,
                    current=current,
                    closes_at=closes,
                    years_left=left,
                    urgency=urgency,
                    description=r.description,
                    verified=scheme.verified,
                    source=r.source,
                )
            )
    return sorted(out, key=lambda x: (x.years_left, x.scheme_id, x.rule_id))


def find_conflicts(kb: KnowledgeBase, scheme_ids: Iterable[str]) -> list[Conflict]:
    ids = sorted(set(scheme_ids))
    schemes = {i: kb.get_scheme(i) for i in ids}
    out = []
    for i, a in enumerate(ids):
        for b in ids[i + 1 :]:
            if b in schemes[a].conflicts_with or a in schemes[b].conflicts_with:
                out.append(
                    Conflict(
                        a=a,
                        b=b,
                        message=(
                            f"{schemes[a].name} and {schemes[b].name} cannot both be "
                            f"availed; choose one."
                        ),
                    )
                )
    return out


# --------------------------------------------------------------------------- plan


def plan(
    kb: KnowledgeBase,
    scheme_ids: Iterable[str],
    held_documents: Iterable[str] = (),
    enrolled_schemes: Iterable[str] = (),
) -> Plan:
    """Ordered steps: documents (dependency order) -> prerequisite schemes -> applications."""
    targets = list(dict.fromkeys(scheme_ids))
    held = set(held_documents)
    enrolled = set(enrolled_schemes)

    # Schemes to act on: targets + transitive prerequisites, stopping at enrolled ones.
    schemes: dict[str, Scheme] = {}
    skipped_schemes: set[str] = set()
    queue = deque(targets)
    while queue:
        sid = queue.popleft()
        if sid in schemes or sid in skipped_schemes:
            continue
        if sid in enrolled:
            skipped_schemes.add(sid)
            continue
        s = kb.get_scheme(sid)
        schemes[sid] = s
        queue.extend(s.prerequisite_schemes)

    # Documents (deduplicated across schemes) and who needs them.
    needs_for: dict[str, set[str]] = {}
    for sid, s in schemes.items():
        for d in needed_documents(kb, s.required_documents, held):
            needs_for.setdefault(d, set()).add(sid)
    all_required = set()
    for s in schemes.values():
        all_required |= needed_documents(kb, s.required_documents)
    skipped_docs = sorted(all_required & held)

    steps: list[PlanStep] = []
    for d in order_documents(kb, set(needs_for)):
        doc = kb.get_document(d)
        office = kb.get_office(doc.issued_by)
        steps.append(
            PlanStep(
                order=len(steps) + 1,
                kind="obtain_document",
                target_id=d,
                name=doc.name,
                issued_by=office.name,
                office_url=office.url,
                depends_on=sorted(x for x in doc.requires_documents if x in needs_for),
                for_schemes=sorted(needs_for[d]),
            )
        )

    g = nx.DiGraph()
    g.add_nodes_from(schemes)
    for sid, s in schemes.items():
        for p in s.prerequisite_schemes:
            if p in schemes:
                g.add_edge(p, sid)
    target_set = set(targets)
    order = nx.lexicographical_topological_sort(g, key=lambda n: (1 if n in target_set else 0, n))
    for sid in order:
        s = schemes[sid]
        steps.append(
            PlanStep(
                order=len(steps) + 1,
                kind="apply" if sid in target_set else "enroll_prerequisite",
                target_id=sid,
                name=s.name,
                depends_on=sorted(
                    [p for p in s.prerequisite_schemes if p in schemes]
                    + [d for d in needed_documents(kb, s.required_documents, held)]
                ),
                for_schemes=sorted(
                    t for t in targets if sid != t and sid in kb.prerequisite_closure([t])
                ),
                verified=s.verified,
            )
        )

    return Plan(
        steps=steps,
        conflicts=find_conflicts(kb, set(schemes) | (enrolled & set(_all_ids(kb)))),
        skipped_documents=skipped_docs,
        skipped_schemes=sorted(skipped_schemes),
    )


def _all_ids(kb: KnowledgeBase) -> list[str]:
    return [s.id for s in kb.list_schemes()]
