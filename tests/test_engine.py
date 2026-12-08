from __future__ import annotations

import pytest

from schemegraph.engine import (
    eval_rule,
    evaluate,
    evaluate_all,
    find_conflicts,
    find_eligible,
    missing_fields,
    near_misses,
    plan,
)
from schemegraph.models import Outcome, Rule, Source, Status

SRC = Source(url="https://example.org", clause="x")


def rule(op, value=None, field="f"):
    return Rule(id="r", field=field, op=op, value=value, description="d", source=SRC)


# ------------------------------------------------------------------ eval_rule


@pytest.mark.parametrize(
    "op,value,actual,expected",
    [
        ("eq", "Karnataka", "karnataka ", Outcome.PASS),
        ("eq", 5, "5", Outcome.PASS),
        ("ne", "x", "y", Outcome.PASS),
        ("in", ["sc", "st"], "SC", Outcome.PASS),
        ("in", ["sc", "st"], "gen", Outcome.FAIL),
        ("not_in", ["sc"], "gen", Outcome.PASS),
        ("lt", 10, 9, Outcome.PASS),
        ("lt", 10, 10, Outcome.FAIL),
        ("lte", 10, 10, Outcome.PASS),
        ("gt", 10, 11, Outcome.PASS),
        ("gte", 18, 17, Outcome.FAIL),
        ("is_true", None, True, Outcome.PASS),
        ("is_true", None, False, Outcome.FAIL),
        ("is_false", None, False, Outcome.PASS),
    ],
)
def test_eval_rule_ops(op, value, actual, expected):
    assert eval_rule(rule(op, value), {"f": actual}).outcome is expected


@pytest.mark.parametrize("profile", [{}, {"f": None}, {"f": "  "}])
def test_missing_value_is_unknown_never_guessed(profile):
    r = eval_rule(rule("gte", 18), profile)
    assert r.outcome is Outcome.UNKNOWN
    assert "need" in r.explanation


@pytest.mark.parametrize("op,value,actual", [("is_true", None, "yes"), ("gte", 18, "eighteen")])
def test_uninterpretable_value_is_unknown(op, value, actual):
    r = eval_rule(rule(op, value), {"f": actual})
    assert r.outcome is Outcome.UNKNOWN
    assert "could not interpret" in r.explanation


def test_explanations_are_plain_language():
    r = eval_rule(rule("gte", 18, field="age"), {"age": 16})
    assert r.explanation.startswith("Does not meet")
    assert "at least 18" in r.explanation


def test_rule_value_validation():
    with pytest.raises(ValueError):
        rule("in", 5)
    with pytest.raises(ValueError):
        rule("lt", "ten")
    with pytest.raises(ValueError):
        rule("is_true", True)


# ------------------------------------------------------------------ evaluate


def test_unknown_profile_needs_info(kb):
    d = evaluate(kb, "base_scheme", {})
    assert d.status is Status.NEEDS_INFO
    assert d.missing_fields == ["age"]
    assert d.failed_rules == []


def test_eligible_with_trace_and_sources(kb):
    d = evaluate(kb, "base_scheme", {"age": 30})
    assert d.status is Status.ELIGIBLE
    assert d.verified is True
    assert len(d.trace) == 1
    assert d.trace[0].source.url == "https://example.org/base"
    assert d.trace[0].source.clause == "s1.1"


def test_failure_trace_records_every_rule(kb):
    d = evaluate(kb, "farmer_scheme", {"farmer": True, "age": 16, "state": "Kerala"})
    assert d.status is Status.INELIGIBLE
    assert [r.rule_id for r in d.failed_rules] == ["adult", "state"]
    assert [r.outcome for r in d.trace] == [Outcome.PASS, Outcome.FAIL, Outcome.FAIL]


def test_fail_dominates_unknown(kb):
    d = evaluate(kb, "farmer_scheme", {"farmer": False})
    assert d.status is Status.INELIGIBLE
    assert set(d.missing_fields) == {"age", "state"}


def test_missing_documents_transitive_and_ordered(kb):
    d = evaluate(kb, "income_scheme", {"income": 50_000})
    assert d.missing_documents == ["id_card", "address_proof", "income_cert"]


def test_held_documents_are_not_missing(kb):
    d = evaluate(kb, "income_scheme", {"income": 50_000}, held_documents=["address_proof"])
    # Holding address_proof means its own prerequisite (id_card) is not needed again.
    assert d.missing_documents == ["income_cert"]


def test_find_eligible_and_missing_fields(kb):
    profile = {"age": 30, "has_bank": True}
    eligible = {d.scheme_id for d in find_eligible(kb, profile)}
    assert eligible == {"base_scheme", "bank_scheme"}
    mf = missing_fields(evaluate_all(kb, profile))
    assert set(mf) == {"income", "category", "farmer", "state"}


def test_near_miss_reports_fixable(kb):
    nm = {n.scheme_id: n for n in near_misses(kb, {"age": 30, "has_bank": False})}
    assert "bank_scheme" in nm
    assert nm["bank_scheme"].fixable is True
    assert nm["bank_scheme"].failed_rule.rule_id == "has_bank"


def test_near_miss_requires_exactly_one_failure(kb):
    nm = {n.scheme_id for n in near_misses(kb, {"age": 10, "has_bank": False})}
    assert "bank_scheme" not in nm  # fails two rules
    assert "base_scheme" in nm


def test_conflicts_symmetric(kb):
    c = find_conflicts(kb, ["alt_income_scheme", "income_scheme", "base_scheme"])
    assert [(x.a, x.b) for x in c] == [("alt_income_scheme", "income_scheme")]
    assert find_conflicts(kb, ["income_scheme"]) == []


# ------------------------------------------------------------------ plan


def test_plan_documents_before_schemes_and_prerequisites_first(kb):
    p = plan(kb, ["farmer_scheme"])
    kinds = [s.kind for s in p.steps]
    ids = [s.target_id for s in p.steps]
    first_scheme = kinds.index("enroll_prerequisite")
    assert all(k == "obtain_document" for k in kinds[:first_scheme])
    assert ids[first_scheme:] == ["base_scheme", "bank_scheme", "farmer_scheme"]
    assert kinds[-1] == "apply"
    # dependency order among documents
    assert ids.index("id_card") < ids.index("bank_account")
    assert set(ids[:first_scheme]) == {"id_card", "bank_account", "land_paper"}
    assert [s.order for s in p.steps] == list(range(1, len(p.steps) + 1))


def test_plan_deduplicates_documents_across_schemes(kb):
    p = plan(kb, ["income_scheme", "alt_income_scheme"])
    doc_ids = [s.target_id for s in p.steps if s.kind == "obtain_document"]
    assert len(doc_ids) == len(set(doc_ids))
    income = next(s for s in p.steps if s.target_id == "income_cert")
    assert income.for_schemes == ["alt_income_scheme", "income_scheme"]
    assert income.issued_by == "Office B"
    assert [(c.a, c.b) for c in p.conflicts] == [("alt_income_scheme", "income_scheme")]


def test_plan_skips_held_documents(kb):
    p = plan(kb, ["bank_scheme"], held_documents=["id_card"])
    doc_ids = [s.target_id for s in p.steps if s.kind == "obtain_document"]
    assert doc_ids == ["bank_account"]
    assert p.skipped_documents == ["id_card"]


def test_plan_skips_enrolled_prerequisites(kb):
    p = plan(kb, ["farmer_scheme"], enrolled_schemes=["bank_scheme"])
    scheme_ids = [s.target_id for s in p.steps if s.kind != "obtain_document"]
    assert scheme_ids == ["farmer_scheme"]
    assert p.skipped_schemes == ["bank_scheme"]


def test_unknown_scheme_raises(kb):
    with pytest.raises(KeyError):
        evaluate(kb, "nope", {})


# ------------------------------------------------------------------ deadlines


@pytest.fixture(scope="module")
def real_kb():
    from schemegraph.kb import InMemoryKB
    from schemegraph.loader import load_catalog

    from .conftest import REAL_DATA

    return InMemoryKB(load_catalog(REAL_DATA))


APY_OK = {
    "is_indian_citizen": True,
    "has_savings_bank_account": True,
    "is_income_tax_payer": False,
}


def test_deadline_from_max_joining_age(real_kb):
    from schemegraph.engine import deadlines

    dl = [d for d in deadlines(real_kb, {**APY_OK, "age": 38}) if d.scheme_id == "atal_pension"]
    assert len(dl) == 1
    d = dl[0]
    assert (d.rule_id, d.field, d.closes_at, d.years_left) == ("max_age", "age", 41, 3)
    assert d.urgency == "soon" and d.verified is False and d.source.is_todo


def test_deadline_urgency_and_lt_bound(real_kb):
    from schemegraph.engine import deadlines

    assert deadlines(real_kb, {**APY_OK, "age": 40})[0].urgency == "urgent"
    ssy = [
        d
        for d in deadlines(real_kb, {"has_daughter": True, "daughter_age": 4})
        if d.scheme_id == "sukanya_samriddhi"
    ]
    assert [(d.field, d.closes_at, d.years_left, d.urgency) for d in ssy] == [
        ("daughter_age", 10, 6, "later")
    ]


def test_no_deadline_when_unknown_failed_or_ineligible(real_kb):
    from schemegraph.engine import deadlines

    assert not [d for d in deadlines(real_kb, {}) if d.scheme_id == "atal_pension"]
    # past the window: rule fails, so no deadline (and the scheme is ineligible)
    assert not [
        d for d in deadlines(real_kb, {**APY_OK, "age": 45}) if d.scheme_id == "atal_pension"
    ]
    # ruled out by another rule: no deadline either
    out = deadlines(real_kb, {**APY_OK, "age": 30, "is_income_tax_payer": True})
    assert not [d for d in out if d.scheme_id == "atal_pension"]


def test_deadlines_sorted_soonest_first(real_kb):
    from schemegraph.engine import deadlines

    out = deadlines(real_kb, {**APY_OK, "age": 25, "has_daughter": True, "daughter_age": 9})
    assert [d.years_left for d in out] == sorted(d.years_left for d in out)
    assert out[0].scheme_id == "sukanya_samriddhi"
