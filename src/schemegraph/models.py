"""Typed data model for the scheme knowledge graph.

Everything here is plain data. Eligibility logic lives in :mod:`schemegraph.engine`.
"""

from __future__ import annotations

from datetime import date
from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Op = Literal["eq", "ne", "in", "not_in", "lt", "lte", "gt", "gte", "is_true", "is_false"]
NUMERIC_OPS = {"lt", "lte", "gt", "gte"}
LIST_OPS = {"in", "not_in"}
BOOL_OPS = {"is_true", "is_false"}

FieldType = Literal["int", "float", "bool", "str", "enum"]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Source(_Strict):
    """Where a fact comes from. ``clause`` is ``"TODO"`` until a human verifies it."""

    url: str
    clause: str = "TODO"

    @property
    def is_todo(self) -> bool:
        return not self.clause.strip() or self.clause.strip().upper() == "TODO"


class Rule(_Strict):
    id: str
    field: str
    op: Op
    value: Any = None
    description: str
    fixable: bool = False
    # "every_member": in a household check the rule must hold for every member (e.g.
    # "no family member paid income tax"). Alone, it is checked on the applicant.
    applies_to: Literal["applicant", "every_member"] = "applicant"
    source: Source

    @model_validator(mode="after")
    def _check_value_matches_op(self) -> Rule:
        if self.op in BOOL_OPS and self.value is not None:
            raise ValueError(f"rule {self.id}: op {self.op} takes no value")
        if self.op in LIST_OPS and not isinstance(self.value, list):
            raise ValueError(f"rule {self.id}: op {self.op} needs a list value")
        if self.op in NUMERIC_OPS and (
            isinstance(self.value, bool) or not isinstance(self.value, (int, float))
        ):
            raise ValueError(f"rule {self.id}: op {self.op} needs a numeric value")
        if self.op in {"eq", "ne"} and self.value is None:
            raise ValueError(f"rule {self.id}: op {self.op} needs a value")
        return self


class Office(_Strict):
    id: str
    name: str
    url: str | None = None


class Document(_Strict):
    id: str
    name: str
    issued_by: str  # Office id
    requires_documents: list[str] = Field(default_factory=list)
    fields: list[str] = Field(default_factory=list)


class Derive(_Strict):
    """How a household check fills a field from the member list.

    ``has_member``: true if any member has ``relation``.
    ``min_member_field``: the smallest ``field`` among members with ``relation``
    (unknown if any of them has no value). Filled only for members whose own relation
    is in ``for_relations`` and who have no value of their own.
    """

    kind: Literal["has_member", "min_member_field"]
    relation: str
    field: str | None = None
    for_relations: list[str] = Field(default_factory=lambda: ["self", "spouse"])

    @model_validator(mode="after")
    def _check(self) -> Derive:
        if self.kind == "min_member_field" and not self.field:
            raise ValueError("min_member_field needs `field`")
        return self


class FieldSpec(_Strict):
    """A profile field the rules can reference, with questions for the intake agent."""

    id: str
    type: FieldType
    description: str
    choices: list[str] | None = None
    question: dict[str, str] = Field(default_factory=dict)  # language code -> question text
    # True for values that grow by one each year (ages). Upper-bound rules on such
    # fields are time windows that close, so the engine reports them as deadlines.
    increases_yearly: bool = False
    # "household": one value for the whole family (asked once in a household check).
    scope: Literal["person", "household"] = "person"
    derive: Derive | None = None


class Scheme(_Strict):
    id: str
    name: str
    level: Literal["central", "state"]
    state: str | None = None
    benefit: str
    rules: list[Rule] = Field(default_factory=list)
    required_documents: list[str] = Field(default_factory=list)
    prerequisite_schemes: list[str] = Field(default_factory=list)
    conflicts_with: list[str] = Field(default_factory=list)
    # "household": one application per family (a household check names who can apply).
    per: Literal["person", "household"] = "person"
    verified: bool = False
    last_checked: date | None = None
    source: Source

    @model_validator(mode="after")
    def _check_state(self) -> Scheme:
        if self.level == "state" and not self.state:
            raise ValueError(f"scheme {self.id}: state-level schemes need `state`")
        ids = [r.id for r in self.rules]
        dupes = {i for i in ids if ids.count(i) > 1}
        if dupes:
            raise ValueError(f"scheme {self.id}: duplicate rule ids {sorted(dupes)}")
        return self


# --------------------------------------------------------------------------- failures

LocalText = dict[str, str]  # language code -> text; "en" is required


def _need_en(t: LocalText, where: str) -> None:
    if not (t.get("en") or "").strip():
        raise ValueError(f"{where}: needs English ('en') text")


class FixStep(_Strict):
    text: LocalText
    office: str | None = None  # Office id
    document: str | None = None  # Document id


class FailureCause(_Strict):
    """A known reason an application is rejected or a benefit payment fails, and its fix.

    ``match`` lists phrases; a status message matches a phrase when it contains every
    word of it (after normalising case, punctuation and common spellings).
    """

    id: str
    title: LocalText
    stage: Literal["application", "payment"]
    applies_to: list[str] = Field(default_factory=list)  # scheme ids; empty = any scheme
    match: list[str] = Field(min_length=1)
    explanation: LocalText
    fix_steps: list[FixStep] = Field(min_length=1)
    verified: bool = False
    last_checked: date | None = None
    source: Source

    @model_validator(mode="after")
    def _check_text(self) -> FailureCause:
        _need_en(self.title, f"failure {self.id} title")
        _need_en(self.explanation, f"failure {self.id} explanation")
        for i, st in enumerate(self.fix_steps):
            _need_en(st.text, f"failure {self.id} fix_steps[{i}]")
        if any(not m.strip() for m in self.match):
            raise ValueError(f"failure {self.id}: empty match phrase")
        return self


# --------------------------------------------------------------------------- scams


class ScamFlag(_Strict):
    """A warning sign of fraud. ``phrases`` (per language) match like failure phrases;
    a phrase preceded by a negation ("do not share OTP") does not count."""

    id: str
    severity: Literal["high", "medium", "low"]
    title: LocalText
    why: LocalText
    phrases: dict[str, list[str]] = Field(min_length=1)  # language -> phrases
    verified: bool = False
    source: Source | None = None

    @model_validator(mode="after")
    def _check(self) -> ScamFlag:
        _need_en(self.title, f"scam flag {self.id} title")
        _need_en(self.why, f"scam flag {self.id} why")
        if not any(p.strip() for ps in self.phrases.values() for p in ps):
            raise ValueError(f"scam flag {self.id}: needs at least one phrase")
        return self


class ReportChannel(_Strict):
    """Where to report fraud or send a grievance (official channels only)."""

    id: str
    name: LocalText
    url: str | None = None
    phone: str | None = None
    use_for: list[str] = Field(min_length=1)  # scam | letter kinds
    how: LocalText
    verified: bool = False
    last_checked: date | None = None

    @model_validator(mode="after")
    def _check(self) -> ReportChannel:
        _need_en(self.name, f"channel {self.id} name")
        _need_en(self.how, f"channel {self.id} how")
        if not (self.url or self.phone):
            raise ValueError(f"channel {self.id}: needs a url or a phone number")
        return self


class LinkFlag(_Strict):
    """Text for a kind of link found in a message (short / lookalike / unofficial)."""

    id: Literal["short", "lookalike", "unofficial"]
    severity: Literal["high", "medium", "low"]
    title: LocalText
    why: LocalText


class ScamConfig(_Strict):
    flags: list[ScamFlag] = Field(min_length=1)
    link_flags: list[LinkFlag] = Field(default_factory=list)
    official_suffixes: list[str] = Field(min_length=1)  # e.g. gov.in, nic.in
    short_link_hosts: list[str] = Field(default_factory=list)
    lookalike_words: list[str] = Field(default_factory=list)  # in an unofficial host -> high
    negations: list[str] = Field(default_factory=list)
    advice: list[LocalText] = Field(default_factory=list)


class ScamFlagHit(BaseModel):
    id: str
    severity: str
    title: str
    why: str
    evidence: list[str]


class LinkCheck(BaseModel):
    url: str
    host: str
    official: bool
    kind: Literal["official", "short", "lookalike", "unofficial"]


class ScamCheck(BaseModel):
    """Warning signs found in a message. ``none_found`` never means "safe"."""

    risk: Literal["high", "medium", "low", "none_found"]
    flags: list[ScamFlagHit]
    links: list[LinkCheck]
    advice: list[str]
    report: list[dict[str, Any]]


# --------------------------------------------------------------------------- results


class Outcome(StrEnum):
    PASS = "pass"
    FAIL = "fail"
    UNKNOWN = "unknown"


class Status(StrEnum):
    ELIGIBLE = "eligible"
    NEEDS_INFO = "needs_info"
    INELIGIBLE = "ineligible"


class RuleResult(BaseModel):
    rule_id: str
    field: str
    op: str
    expected: Any = None
    actual: Any = None
    outcome: Outcome
    explanation: str
    fixable: bool
    source: Source
    # household checks of every_member rules: whose value failed / is missing
    members_failed: list[str] = Field(default_factory=list)
    members_unknown: list[str] = Field(default_factory=list)


class Decision(BaseModel):
    scheme_id: str
    scheme_name: str
    status: Status
    verified: bool
    benefit: str
    failed_rules: list[RuleResult] = Field(default_factory=list)
    missing_fields: list[str] = Field(default_factory=list)
    missing_documents: list[str] = Field(default_factory=list)
    trace: list[RuleResult] = Field(default_factory=list)
    source: Source


class NearMiss(BaseModel):
    scheme_id: str
    scheme_name: str
    failed_rule: RuleResult
    fixable: bool
    unknown_fields: list[str] = Field(default_factory=list)


Urgency = Literal["urgent", "soon", "later"]


class Deadline(BaseModel):
    """A time window that closes: an upper-bound rule on a yearly-increasing field.

    Derived only from scheme rules; ``closes_at`` is the first value that fails the rule.
    """

    scheme_id: str
    scheme_name: str
    rule_id: str
    field: str
    current: float
    closes_at: float
    years_left: float
    urgency: Urgency
    description: str
    verified: bool
    source: Source


class FixStepOut(BaseModel):
    order: int
    text: str
    office: str | None = None
    office_url: str | None = None
    document: str | None = None
    document_id: str | None = None


class DiagnosisMatch(BaseModel):
    cause_id: str
    title: str
    stage: str
    explanation: str
    fix_steps: list[FixStepOut]
    matched_phrases: list[str]
    score: int
    applies_to: list[str]
    verified: bool
    source: Source


class Diagnosis(BaseModel):
    message: str
    recognized: bool
    matches: list[DiagnosisMatch] = Field(default_factory=list)


class Conflict(BaseModel):
    a: str
    b: str
    message: str


StepKind = Literal["obtain_document", "enroll_prerequisite", "apply"]


class PlanStep(BaseModel):
    order: int
    kind: StepKind
    target_id: str
    name: str
    issued_by: str | None = None  # office name, for documents
    office_url: str | None = None
    depends_on: list[str] = Field(default_factory=list)
    for_schemes: list[str] = Field(default_factory=list)
    verified: bool | None = None  # for scheme steps


class Plan(BaseModel):
    steps: list[PlanStep]
    conflicts: list[Conflict] = Field(default_factory=list)
    skipped_documents: list[str] = Field(default_factory=list)
    skipped_schemes: list[str] = Field(default_factory=list)


Profile = dict[str, Any]
