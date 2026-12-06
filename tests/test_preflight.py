from __future__ import annotations

from datetime import date

import pytest

from schemegraph.preflight import DocumentInput, normalise_text, parse_date, preflight


def docs(*field_sets, types=None):
    types = types or [f"doc{i}" for i in range(len(field_sets))]
    return [DocumentInput(doc_type=t, fields=f) for t, f in zip(types, field_sets, strict=True)]


def codes(result):
    return [(f.code, f.severity) for f in result.findings]


def test_identical_documents_are_ready():
    r = preflight(
        docs(
            {"name": "Ravi Kumar", "dob": "01/02/1990"},
            {"name": "RAVI  KUMAR.", "dob": "1990-02-01"},
        )
    )
    assert r.findings == []
    assert r.ready_to_submit is True


def test_name_reordered_is_warning():
    r = preflight(docs({"name": "Kumar Ravi"}, {"name": "Ravi Kumar"}))
    assert codes(r) == [("NAME_ORDER", "warning")]
    assert r.ready_to_submit is True


def test_name_small_typo_is_warning():
    r = preflight(docs({"name": "Lakshmi Narayana"}, {"name": "Laxmi Narayana"}))
    assert codes(r) == [("NAME_SIMILAR", "warning")]


def test_name_different_is_error():
    r = preflight(docs({"name": "Ravi Kumar"}, {"name": "Suresh Patil"}))
    assert codes(r) == [("NAME_MISMATCH", "error")]
    assert r.ready_to_submit is False


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("01/02/1990", date(1990, 2, 1)),
        ("01-02-1990", date(1990, 2, 1)),
        ("1990-02-01", date(1990, 2, 1)),
        ("1 Feb 1990", date(1990, 2, 1)),
        ("01.02.1990", date(1990, 2, 1)),
        ("1990", 1990),
        ("not a date", None),
    ],
)
def test_parse_date_formats(raw, expected):
    assert parse_date(raw) == expected


def test_dob_mismatch_is_error():
    r = preflight(docs({"dob": "01/02/1990"}, {"dob": "02/01/1990"}))
    assert codes(r) == [("DOB_MISMATCH", "error")]


def test_dob_year_only_matching_is_ok():
    r = preflight(docs({"dob": "1990"}, {"dob": "01/02/1990"}))
    assert r.findings == []


def test_dob_day_month_swap_only_valid_as_mm_dd_is_error():
    r = preflight(docs({"dob": "14/03/1988"}, {"dob": "03/14/1988"}))
    assert codes(r) == [("DOB_MISMATCH", "error")]
    assert "swapped" in r.findings[0].message


def test_dob_unparseable_is_warning():
    r = preflight(docs({"dob": "??"}, {"dob": "01/02/1990"}))
    assert codes(r) == [("DOB_UNPARSEABLE", "warning")]


def test_gender_mismatch_is_error_and_synonyms_match():
    assert preflight(docs({"gender": "F"}, {"gender": "Female"})).findings == []
    assert preflight(docs({"gender": "महिला"}, {"gender": "female"})).findings == []
    r = preflight(docs({"gender": "M"}, {"gender": "Female"}))
    assert codes(r) == [("GENDER_MISMATCH", "error")]


def test_address_mismatch_is_warning():
    r = preflight(
        docs(
            {"address": "12 MG Road, Mysuru, Karnataka 570001"},
            {"address": "House 4, Ward 7, Hubballi, Dharwad"},
        )
    )
    assert codes(r) == [("ADDRESS_MISMATCH", "warning")]
    assert r.ready_to_submit is True


def test_abbreviated_address_is_ok():
    r = preflight(
        docs({"address": "12 MG Road, Mysuru, Karnataka 570001"}, {"address": "12 MG Road Mysuru"})
    )
    assert r.findings == []


def test_different_subjects_not_cross_checked():
    r = preflight(
        [
            DocumentInput(doc_type="id_card", fields={"name": "Ravi Kumar"}),
            DocumentInput(doc_type="birth_certificate", subject="child", fields={"name": "Asha"}),
        ]
    )
    assert r.findings == []


def test_missing_required_documents(kb):
    r = preflight(docs({"name": "A"}, types=["id_card"]), kb=kb, scheme_ids=["bank_scheme"])
    assert r.missing_documents == ["bank_account"]
    assert ("MISSING_DOCUMENT", "error") in codes(r)
    assert r.ready_to_submit is False


def test_normalise_text():
    assert normalise_text("  R.  Kumar-Singh ") == "r kumar singh"
