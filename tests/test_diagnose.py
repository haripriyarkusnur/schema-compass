from __future__ import annotations

import pytest

from schemegraph.diagnose import diagnose, normalize, phrase_in
from schemegraph.loader import DataError, load_catalog

from .conftest import REAL_DATA
from .test_loader_graph import _edit_yaml, tmp_kb  # noqa: F401


def test_normalize_spelling_variants():
    assert normalize("AADHAR not-seeded; e-KYC pending, A/c dormant") == [
        "aadhaar", "not", "seeded", "ekyc", "pending", "account", "dormant",
    ]  # fmt: skip


@pytest.mark.parametrize(
    "phrase,text,hit",
    [
        ("aadhaar not seeded", "Aadhaar is not seeded with bank", True),
        ("aadhaar not seeded", "aadhaar seeded yes account not active", False),
        ("land seeding no", "Land Seeding : NO", True),
        ("land seeding no", "no land seeding", False),  # order matters
        ("a b", "a x y b", True),
        ("a b", "a x y z b", False),  # gap of 3 > MAX_GAP
    ],
)
def test_phrase_in_order_with_small_gaps(phrase, text, hit):
    assert phrase_in(normalize(phrase), normalize(text)) is hit


def test_diagnose_matches_resolves_offices_and_language(catalog):
    d = diagnose(catalog, "Payment failed: Aadhar NOT seeded", lang="hi")
    assert d.recognized
    [m] = d.matches
    assert m.cause_id == "link_missing" and m.matched_phrases == ["aadhaar not seeded"]
    assert m.title == "आईडी बैंक से नहीं जुड़ी"  # localized
    assert m.explanation == "The ID is not linked to the bank account."  # falls back to en
    assert [s.order for s in m.fix_steps] == [1, 2]
    assert (m.fix_steps[0].office, m.fix_steps[0].office_url) == ("Office B", None)
    assert m.fix_steps[0].document == "ID card" and m.fix_steps[1].office is None
    assert m.verified is False and m.source.is_todo


def test_diagnose_unrecognized_is_not_guessed(catalog):
    d = diagnose(catalog, "Your request has been received")
    assert d.recognized is False and d.matches == []


def test_scheme_specific_causes_are_filtered(catalog):
    assert diagnose(catalog, "Land seeding: No", "farmer_scheme").recognized
    assert not diagnose(catalog, "Land seeding: No", "bank_scheme").recognized
    # no scheme given: every cause is considered
    assert diagnose(catalog, "Land seeding: No").recognized


def test_multiple_matches_ranked_by_specificity(catalog):
    d = diagnose(catalog, "aadhaar not seeded and not linked; land not verified")
    assert [(m.cause_id, m.score) for m in d.matches] == [("link_missing", 5), ("farmer_land", 3)]
    # equal scores fall back to id order, so output is stable
    d = diagnose(catalog, "aadhaar not seeded; land not verified")
    assert [m.cause_id for m in d.matches] == ["farmer_land", "link_missing"]


@pytest.mark.parametrize(
    "edit,msg",
    [
        (lambda d: d["failures"][0]["fix_steps"][0].update(office="nope"), "unknown office"),
        (lambda d: d["failures"][0]["fix_steps"][0].update(document="nope"), "unknown document"),
        (lambda d: d["failures"][1].update(applies_to=["nope"]), "unknown scheme"),
        (lambda d: d["failures"].append(dict(d["failures"][0])), "duplicate failure id"),
        (lambda d: d["failures"][0].update(title={"hi": "x"}), "English"),
        (lambda d: d["failures"][0].update(match=[]), "match"),
    ],
)
def test_failure_catalog_validation(tmp_kb, edit, msg):  # noqa: F811
    _edit_yaml(tmp_kb / "failures.yaml", edit)
    with pytest.raises(DataError, match=msg):
        load_catalog(tmp_kb)


def test_real_failure_catalog_loads_and_is_marked_unverified():
    cat = load_catalog(REAL_DATA)
    assert len(cat.failures) >= 5
    for c in cat.failures.values():
        assert c.verified is False and c.source.is_todo
        assert {"en", "hi", "kn"} <= set(c.title) and {"en", "hi", "kn"} <= set(c.explanation)
        for st in c.fix_steps:
            assert {"en", "hi", "kn"} <= set(st.text)
