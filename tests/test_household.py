"""Household checks on the real seed data (PM-KISAN and SSY are per household, APY per person)."""

from __future__ import annotations

import pytest

from schemegraph.engine import evaluate
from schemegraph.household import Household, check_household, member_profiles
from schemegraph.kb import InMemoryKB
from schemegraph.loader import DataError, load_catalog
from schemegraph.models import Status

from .conftest import REAL_DATA
from .test_loader_graph import _edit_yaml, tmp_kb  # noqa: F401

# The household mechanics are tested on the three original seed schemes (one family
# scheme with an every-member rule, one family scheme with a derived field, one
# per-person scheme), so adding schemes to data/ does not change these expectations.
SEED = {"pm_kisan", "sukanya_samriddhi", "atal_pension"}


@pytest.fixture(scope="module")
def kb():
    cat = load_catalog(REAL_DATA)
    cat.schemes = {k: v for k, v in cat.schemes.items() if k in SEED}
    return InMemoryKB(cat)


ADULT_OK = {
    "is_indian_citizen": True,
    "has_savings_bank_account": True,
    "is_income_tax_payer": False,
    "is_government_employee": False,
    "holds_constitutional_post": False,
    "is_registered_professional": False,
    "monthly_pension": 0,
}


def family(**over):
    members = [
        {"id": "m1", "name": "Ravi", "relation": "self", "profile": {"age": 36, **ADULT_OK}},
        {"id": "m2", "name": "Lakshmi", "relation": "spouse", "profile": {"age": 33, **ADULT_OK}},
        {
            "id": "m3",
            "name": "Priya",
            "relation": "daughter",
            "profile": {"age": 6, "is_income_tax_payer": False},
        },
        {
            "id": "m4",
            "name": "Arjun",
            "relation": "son",
            "profile": {"age": 12, "is_income_tax_payer": False},
        },
    ]
    hh = {
        "members": members,
        "shared": {"owns_cultivable_land": True, "ssy_accounts_in_family": 0, "state": "Karnataka"},
    }
    hh.update(over)
    return Household.model_validate(hh)


def by_id(res):
    return {m.member_id: m for m in res.members}


def test_profiles_merge_shared_and_derive_from_members(kb):
    p = member_profiles(kb, family())
    assert p["m1"]["owns_cultivable_land"] is True and p["m3"]["state"] == "Karnataka"
    assert (p["m1"]["has_daughter"], p["m1"]["daughter_age"]) == (True, 6)
    assert (p["m2"]["has_daughter"], p["m2"]["daughter_age"]) == (True, 6)
    # relations are relative to the person filling in: children are not guardians here
    assert p["m3"]["has_daughter"] is False and "daughter_age" not in p["m3"]


def test_household_member_answers_cannot_override_shared_fields(kb):
    hh = family()
    hh.members[0].profile["owns_cultivable_land"] = False  # household field: ignored
    assert member_profiles(kb, hh)["m1"]["owns_cultivable_land"] is True


def test_whole_family_result(kb):
    res = check_household(kb, family())
    m = by_id(res)
    # APY is per person: both parents, not the children (too young)
    assert [d.scheme_id for d in m["m1"].eligible] == ["atal_pension"]
    assert [d.scheme_id for d in m["m2"].eligible] == ["atal_pension"]
    assert [d.scheme_id for d in m["m3"].ineligible] == ["atal_pension"]
    fam = {h.scheme_id: h for h in res.household_schemes}
    # PM-KISAN and SSY: once for the family, first eligible member applies
    assert fam["pm_kisan"].status is Status.ELIGIBLE and fam["pm_kisan"].applicant == "m1"
    assert fam["sukanya_samriddhi"].status is Status.ELIGIBLE
    assert fam["sukanya_samriddhi"].eligible_members == ["m1", "m2"]
    assert res.total_eligible == 4  # APY x2 + PM-KISAN + SSY
    assert res.questions == []
    # the applicant's plan carries the family schemes; documents are per person
    steps = [s.target_id for s in m["m1"].plan.steps]
    assert {"pm_kisan", "sukanya_samriddhi", "atal_pension", "aadhaar"} <= set(steps)
    assert "pm_kisan" not in [s.target_id for s in m["m2"].plan.steps]
    assert m["m3"].plan is None
    # deadlines: SSY for the applicant (daughter 6 -> 4 years), APY for each parent
    assert [(d.scheme_id, d.years_left) for d in m["m1"].deadlines] == [
        ("sukanya_samriddhi", 4),
        ("atal_pension", 5),
    ]


def test_every_member_rule_one_tax_payer_rules_out_the_family(kb):
    hh = family()
    hh.members[3].profile["is_income_tax_payer"] = True  # the son
    res = check_household(kb, hh)
    pk = next(h for h in res.household_schemes if h.scheme_id == "pm_kisan")
    assert pk.status is Status.INELIGIBLE and pk.applicant is None
    rule = next(r for r in pk.decisions["m1"].failed_rules if r.rule_id == "not_income_tax_payer")
    assert rule.members_failed == ["Arjun"] and "Arjun" in rule.explanation
    # APY is decided per person: the parents are unaffected
    assert [d.scheme_id for d in by_id(res)["m1"].eligible] == ["atal_pension"]


def test_alone_every_member_rule_checks_the_applicant_only(kb):
    profile = {**ADULT_OK, "age": 40, "owns_cultivable_land": True}
    assert evaluate(kb, "pm_kisan", profile).status is Status.ELIGIBLE


def test_questions_go_to_the_right_person(kb):
    hh = family(shared={"state": "Karnataka"})  # land + SSY count unknown
    del hh.members[2].profile["is_income_tax_payer"]  # Priya's tax answer unknown
    del hh.members[2].profile["age"]  # Priya's age unknown -> daughter_age unknown
    res = check_household(kb, hh)
    asked = {(q.member_id, q.field) for q in res.questions}
    assert (None, "owns_cultivable_land") in asked  # household question, asked once
    assert (None, "ssy_accounts_in_family") in asked
    assert ("m3", "is_income_tax_payer") in asked  # every_member rule
    assert ("m3", "age") in asked  # source of the parents' derived daughter_age
    assert not any(f == "daughter_age" for _, f in asked)  # derived: never asked directly
    assert res.questions[0].member_id is None  # household questions first
    # a family scheme asks its first possible applicant only, not every adult
    assert ("m2", "owns_cultivable_land") not in asked


def test_duplicate_names_are_told_apart(kb):
    hh = family()
    hh.members[3].name = "Priya"
    hh.members[3].profile["is_income_tax_payer"] = True
    res = check_household(kb, hh)
    pk = next(h for h in res.household_schemes if h.scheme_id == "pm_kisan")
    rule = next(r for r in pk.decisions["m1"].failed_rules if r.rule_id == "not_income_tax_payer")
    assert rule.members_failed == ["Priya (2)"]


def test_household_validation():
    with pytest.raises(ValueError, match="unique"):
        Household.model_validate({"members": [{"id": "a", "name": "A"}, {"id": "a", "name": "B"}]})
    with pytest.raises(ValueError, match="relation"):
        Household.model_validate({"members": [{"id": "a", "name": "A", "relation": "cousin"}]})
    with pytest.raises(ValueError):
        Household.model_validate({"members": []})


def test_derive_must_reference_a_known_field(tmp_kb):  # noqa: F811
    def edit(d):
        d["fields"][0]["derive"] = {
            "kind": "min_member_field",
            "relation": "daughter",
            "field": "nope",
        }

    _edit_yaml(tmp_kb / "fields.yaml", edit)
    with pytest.raises(DataError, match="derives from unknown field"):
        load_catalog(tmp_kb)
