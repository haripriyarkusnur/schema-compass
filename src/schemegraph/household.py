"""Whole-household eligibility: every member checked, family-level schemes once.

A household is a list of members (name, relation to the person filling it in, their own
answers) plus answers shared by the family (fields with ``scope: household``). For each
member the engine sees: shared answers + their own answers + fields derived from the
member list (e.g. a parent's ``daughter_age`` from the daughters listed).

* ``per: person`` schemes are decided for every member.
* ``per: household`` schemes (one application per family) are decided for every member
  as the possible applicant; the household gets the best status and the first eligible
  member (in the order given) is named as the applicant. ``every_member`` rules are
  checked across the whole household.
* Questions are attributed to the member whose answer is missing, or to the household.
  For a family scheme they come from the first member (in order) who could still apply,
  so the same question is not asked of every adult.

Derived facts are relative to the person filling in the form: ``relation`` says how each
member is related to them. So "has a daughter" is derived for them and their spouse
(``for_relations``); other members are treated as having no daughter in this household.

Nothing is guessed: a missing answer stays unknown and becomes a question.
"""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field, field_validator

from . import engine
from .kb import KnowledgeBase
from .models import Deadline, Decision, FieldSpec, Outcome, Plan, Profile, Status

RELATIONS = ("self", "spouse", "son", "daughter", "father", "mother", "other")


class Member(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=80)
    relation: str = "other"
    profile: dict[str, Any] = Field(default_factory=dict)

    @field_validator("relation")
    @classmethod
    def _relation(cls, v: str) -> str:
        if v not in RELATIONS:
            raise ValueError(f"relation must be one of {', '.join(RELATIONS)}")
        return v


class Household(BaseModel):
    members: list[Member] = Field(min_length=1, max_length=20)
    shared: dict[str, Any] = Field(default_factory=dict)
    held_documents: dict[str, list[str]] = Field(default_factory=dict)  # member id -> docs

    @field_validator("members")
    @classmethod
    def _unique_ids(cls, v: list[Member]) -> list[Member]:
        ids = [m.id for m in v]
        if len(set(ids)) != len(ids):
            raise ValueError("member ids must be unique")
        return v


class Question(BaseModel):
    field: str
    type: str | None
    choices: list[str] | None = None
    question: dict[str, str] = Field(default_factory=dict)
    member_id: str | None = None  # None: a household question


class MemberResult(BaseModel):
    member_id: str
    name: str
    relation: str
    profile: dict[str, Any]
    eligible: list[Decision] = Field(default_factory=list)
    needs_info: list[Decision] = Field(default_factory=list)
    ineligible: list[Decision] = Field(default_factory=list)
    deadlines: list[Deadline] = Field(default_factory=list)
    plan: Plan | None = None


class HouseholdScheme(BaseModel):
    scheme_id: str
    scheme_name: str
    benefit: str
    verified: bool
    status: Status
    applicant: str | None = None  # member id
    eligible_members: list[str] = Field(default_factory=list)
    decisions: dict[str, Decision] = Field(default_factory=dict)  # member id -> decision


class HouseholdResult(BaseModel):
    members: list[MemberResult]
    household_schemes: list[HouseholdScheme]
    questions: list[Question]
    total_eligible: int  # benefits found: (member, person scheme) pairs + family schemes


_RANK = {Status.ELIGIBLE: 0, Status.NEEDS_INFO: 1, Status.INELIGIBLE: 2}


def _derive(spec: FieldSpec, member: Member, members: list[Member]) -> Any:
    d = spec.derive
    assert d is not None
    if member.relation not in d.for_relations:
        # relations are relative to the person filling in; for others we only know
        # they have no such relative listed in this household
        return False if d.kind == "has_member" else None
    related = [m for m in members if m.relation == d.relation and m.id != member.id]
    if d.kind == "has_member":
        return bool(related)
    values = [m.profile.get(d.field) for m in related]  # type: ignore[arg-type]
    if not values or any(v is None for v in values):
        return None  # no such member, or one of them has no value: unknown
    nums = [engine._as_number(v) for v in values]
    if any(n is None for n in nums):
        return None
    low = min(nums)  # type: ignore[type-var]
    return int(low) if float(low).is_integer() else low


def member_profiles(kb: KnowledgeBase, hh: Household) -> dict[str, Profile]:
    """The profile the engine sees for each member."""
    specs = {f.id: f for f in kb.list_fields()}
    household_fields = {f for f, s in specs.items() if s.scope == "household"}
    shared = {k: v for k, v in hh.shared.items() if k in household_fields}
    out: dict[str, Profile] = {}
    for m in hh.members:
        own = {k: v for k, v in m.profile.items() if k not in household_fields}
        p: Profile = {**own, **shared}
        for fid, spec in specs.items():
            if spec.derive and p.get(fid) is None:
                v = _derive(spec, m, hh.members)
                if v is not None:
                    p[fid] = v
        out[m.id] = p
    return out


def _questions(
    kb: KnowledgeBase,
    hh: Household,
    profiles: dict[str, Profile],
    decisions: list[tuple[str, Decision]],
) -> list[Question]:
    """Missing answers that would decide a needs_info scheme, attributed to whoever owns them."""
    specs = {f.id: f for f in kb.list_fields()}
    by_label = {label: mid for mid, label in _labels(hh).items()}
    wanted: dict[tuple[str | None, str], None] = {}

    def want(member_id: str | None, fid: str) -> None:
        spec = specs.get(fid)
        if spec and spec.derive:
            # ask for the source field of the related members that lack it
            d = spec.derive
            if d.kind == "min_member_field":
                for m in hh.members:
                    if m.relation == d.relation and m.profile.get(d.field) is None:
                        wanted.setdefault((m.id, d.field), None)  # type: ignore[arg-type]
            return
        if spec and spec.scope == "household":
            wanted.setdefault((None, fid), None)
        else:
            wanted.setdefault((member_id, fid), None)

    for member_id, d in decisions:
        if d.status is not Status.NEEDS_INFO:
            continue
        for r in d.trace:
            if r.outcome is not Outcome.UNKNOWN:
                continue
            if r.members_unknown:
                for n in r.members_unknown:
                    want(by_label.get(n), r.field)
            elif profiles[member_id].get(r.field) is None:
                want(member_id, r.field)

    out = []
    for (mid, fid), _ in wanted.items():
        spec = specs.get(fid)
        out.append(
            Question(
                field=fid,
                type=spec.type if spec else None,
                choices=spec.choices if spec else None,
                question=spec.question if spec else {},
                member_id=mid,
            )
        )
    # household questions first, then members in the order given
    order = {None: -1, **{m.id: i for i, m in enumerate(hh.members)}}
    out.sort(key=lambda q: order.get(q.member_id, 99))
    return out


def _labels(hh: Household) -> dict[str, str]:
    """Member id -> name used in explanations; repeated names get a number."""
    seen: dict[str, int] = {}
    out = {}
    for m in hh.members:
        seen[m.name] = seen.get(m.name, 0) + 1
        out[m.id] = m.name if seen[m.name] == 1 else f"{m.name} ({seen[m.name]})"
    return out


def check_household(kb: KnowledgeBase, hh: Household) -> HouseholdResult:
    profiles = member_profiles(kb, hh)
    labels = _labels(hh)
    members_ctx = [(labels[m.id], profiles[m.id]) for m in hh.members]
    person_schemes = [s for s in kb.list_schemes() if s.per == "person"]
    family_schemes = [s for s in kb.list_schemes() if s.per == "household"]
    all_decisions: list[tuple[str, Decision]] = []

    results: dict[str, MemberResult] = {}
    for m in hh.members:
        held = hh.held_documents.get(m.id, [])
        ds = [engine.evaluate(kb, s, profiles[m.id], held, members_ctx) for s in person_schemes]
        all_decisions += [(m.id, d) for d in ds]
        groups = engine.group_by_status(ds)
        results[m.id] = MemberResult(
            member_id=m.id,
            name=m.name,
            relation=m.relation,
            profile=profiles[m.id],
            eligible=groups["eligible"],
            needs_info=groups["needs_info"],
            ineligible=groups["ineligible"],
            deadlines=engine.deadlines(kb, profiles[m.id], ds),
        )

    hh_schemes: list[HouseholdScheme] = []
    for s in family_schemes:
        per_member = {
            m.id: engine.evaluate(
                kb, s, profiles[m.id], hh.held_documents.get(m.id, []), members_ctx
            )
            for m in hh.members
        }
        eligible = [mid for mid, d in per_member.items() if d.status is Status.ELIGIBLE]
        status = min((d.status for d in per_member.values()), key=_RANK.__getitem__)
        applicant = eligible[0] if eligible else None
        if status is Status.NEEDS_INFO:
            first = next(mid for mid, d in per_member.items() if d.status is Status.NEEDS_INFO)
            all_decisions.append((first, per_member[first]))
        if applicant:
            results[applicant].deadlines += engine.deadlines(
                kb, profiles[applicant], [per_member[applicant]]
            )
        hh_schemes.append(
            HouseholdScheme(
                scheme_id=s.id,
                scheme_name=s.name,
                benefit=s.benefit,
                verified=s.verified,
                status=status,
                applicant=applicant,
                eligible_members=eligible,
                decisions=per_member,
            )
        )

    # one plan per member: their own schemes + family schemes they apply for
    for m in hh.members:
        r = results[m.id]
        ids = [d.scheme_id for d in r.eligible] + [
            h.scheme_id for h in hh_schemes if h.applicant == m.id
        ]
        if ids:
            r.plan = engine.plan(kb, ids, hh.held_documents.get(m.id, []))
        r.deadlines.sort(key=lambda x: (x.years_left, x.scheme_id, x.rule_id))

    total = sum(len(r.eligible) for r in results.values()) + sum(
        1 for h in hh_schemes if h.status is Status.ELIGIBLE
    )
    return HouseholdResult(
        members=[results[m.id] for m in hh.members],
        household_schemes=hh_schemes,
        questions=_questions(kb, hh, profiles, all_decisions),
        total_eligible=total,
    )
