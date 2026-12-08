"""Call the MCP tool functions in-process (fast) and check every response has the notice."""

from __future__ import annotations

import pytest

from schemegraph import mcp_server as srv

from .conftest import FIXTURE_KB


@pytest.fixture(autouse=True)
def fixture_kb(monkeypatch):
    monkeypatch.setenv("SCHEME_DATA_DIR", str(FIXTURE_KB))
    monkeypatch.setenv("GRAPH_BACKEND", "memory")
    srv.reset_kb()
    yield
    srv.reset_kb()


def test_every_tool_includes_notice():
    profile = {"age": 30, "has_bank": False}
    responses = [
        srv.list_schemes(),
        srv.get_scheme("base_scheme"),
        srv.list_fields(["age"]),
        srv.find_eligible_schemes(profile),
        srv.explain_decision("bank_scheme", profile),
        srv.list_near_misses(profile),
        srv.list_deadlines(profile),
        srv.check_household_eligibility(
            {"members": [{"id": "a", "name": "A", "profile": profile}]}
        ),
        srv.check_household_eligibility({"members": []}),
        srv.diagnose_problem("Aadhaar not seeded"),
        srv.diagnose_problem("   "),
        srv.list_failure_causes(),
        srv.get_prerequisites("farmer_scheme"),
        srv.plan_application_path(["bank_scheme"]),
        srv.preflight_check([{"doc_type": "id_card", "fields": {"name": "A"}}], ["base_scheme"]),
        srv.get_scheme("missing"),
    ]
    for r in responses:
        assert r["notice"] == srv.NOTICE


def test_list_schemes_state_filter():
    ids = {s["id"] for s in srv.list_schemes(state="Kerala")["schemes"]}
    assert "farmer_scheme" not in ids and "base_scheme" in ids
    ids = {s["id"] for s in srv.list_schemes(state="karnataka")["schemes"]}
    assert "farmer_scheme" in ids


def test_explain_decision_has_trace_with_sources():
    d = srv.explain_decision("bank_scheme", {"age": 30, "has_bank": False})["decision"]
    assert d["status"] == "ineligible"
    assert d["trace"][0]["source"]["url"] == "https://example.org/bank"
    assert d["verified"] is False


def test_near_misses_fixable():
    nm = srv.list_near_misses({"age": 30, "has_bank": False})["near_misses"]
    assert [(n["scheme_id"], n["fixable"]) for n in nm] == [("bank_scheme", True)]


def test_get_prerequisites():
    r = srv.get_prerequisites("farmer_scheme")
    assert [p["id"] for p in r["prerequisite_schemes"]] == ["bank_scheme", "base_scheme"]
    assert [d["id"] for d in r["documents"]] == ["id_card", "bank_account", "land_paper"]


def test_preflight_tool():
    r = srv.preflight_check(
        [
            {"doc_type": "id_card", "fields": {"name": "Ravi Kumar", "dob": "01/01/1990"}},
            {"doc_type": "bank_account", "fields": {"name": "Ravi Kumar", "dob": "02/01/1990"}},
        ],
        ["bank_scheme"],
    )["preflight"]
    assert r["ready_to_submit"] is False
    assert [f["code"] for f in r["findings"]] == ["DOB_MISMATCH"]


def test_diagnose_problem_tool():
    r = srv.diagnose_problem("Status: AADHAR NOT SEEDED", language="hi")
    assert r["diagnosis"]["recognized"] is True
    assert r["diagnosis"]["matches"][0]["cause_id"] == "link_missing"
    assert srv.diagnose_problem("all good")["diagnosis"] == {
        "message": "all good",
        "recognized": False,
        "matches": [],
    }
    assert "unknown scheme" in srv.diagnose_problem("x", scheme_id="nope")["error"]
    ids = {c["id"] for c in srv.list_failure_causes()["causes"]}
    assert ids == {"link_missing", "farmer_land"}


def test_check_household_tool():
    r = srv.check_household_eligibility(
        {
            "members": [
                {
                    "id": "a",
                    "name": "A",
                    "relation": "self",
                    "profile": {"age": 30, "has_bank": True},
                }
            ]
        }
    )
    [m] = r["result"]["members"]
    assert {d["scheme_id"] for d in m["eligible"]} == {"base_scheme", "bank_scheme"}
    assert "invalid household" in srv.check_household_eligibility({"members": []})["error"]
