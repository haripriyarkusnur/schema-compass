"""The benchmark itself is tested: engine must match every hand label; scoring is correct."""

from __future__ import annotations

import sys

from .conftest import REAL_DATA, ROOT

sys.path.insert(0, str(ROOT))
from eval import run_eval  # noqa: E402
from schemegraph.kb import InMemoryKB  # noqa: E402
from schemegraph.loader import load_catalog  # noqa: E402


def test_profiles_well_formed():
    profiles = run_eval.load_profiles()
    assert 30 <= len(profiles) <= 80
    assert len({p["id"] for p in profiles}) == len(profiles)
    schemes = set(load_catalog(REAL_DATA).schemes)
    seen: dict[str, set[str]] = {s: set() for s in schemes}
    for p in profiles:
        assert set(p["expected"]) <= schemes
        assert set(p["expected"].values()) <= set(run_eval.STATUSES)
        for sid, status in p["expected"].items():
            seen[sid].add(status)
    # Every scheme has at least one hand-labelled eligible and one ineligible case.
    for sid, statuses in seen.items():
        assert {"eligible", "ineligible"} <= statuses, sid


def test_engine_matches_all_labels():
    kb = InMemoryKB(load_catalog(REAL_DATA))
    profiles = run_eval.load_profiles()
    s = run_eval.score(run_eval.predict_engine(kb, profiles), profiles)
    assert s["errors"] == []
    assert s["accuracy"] == 1.0


def test_score_counts_errors():
    profiles = [{"id": "a", "expected": {"x": "eligible", "y": "ineligible"}}]
    s = run_eval.score({("a", "x"): "eligible", ("a", "y"): "needs_info"}, profiles)
    assert s["accuracy"] == 0.5 and s["errors"][0]["predicted"] == "needs_info"


def test_preflight_metrics():
    cases = [
        {
            "id": "1",
            "injection": "i",
            "documents": [
                {"doc_type": "a", "fields": {"name": "Ravi Kumar"}},
                {"doc_type": "b", "fields": {"name": "Prakash Rao"}},
            ],
            "expected": [{"field": "name", "severity": "error"}],
        },
        {
            "id": "2",
            "injection": "i",
            "documents": [
                {"doc_type": "a", "fields": {"gender": "M"}},
                {"doc_type": "b", "fields": {"gender": "F"}},
            ],
            "expected": [],
        },
    ]
    pf = run_eval.eval_preflight(cases)
    assert (pf["tp"], pf["fp"], pf["fn"]) == (1, 1, 0)
    assert pf["precision"] == 0.5 and pf["recall"] == 1.0


def test_baseline_skips_without_key(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    preds, note = run_eval.run_baseline(None, [])
    assert preds is None and "ANTHROPIC_API_KEY" in note


def test_predict_baseline_uses_retrieval_and_llm():
    from schemegraph.rag.store import Chunk

    class Store:
        def query(self, q, sid, k=6):
            return [Chunk(text="Age 18-40", scheme_id=sid, url="u", section="s", distance=0.1)]

    class LLM:
        def complete_json(self, system, messages, schema):
            assert "Age 18-40" in messages[0]["content"]
            return schema(status="needs_info", reason="age unknown")

    assert run_eval.predict_baseline({}, "atal_pension", "APY", Store(), LLM()) == "needs_info"


def test_diagnose_cases_well_formed_and_no_false_alarms():
    cat = load_catalog(REAL_DATA)
    cases = run_eval.load_diagnose_cases()
    assert len({c["id"] for c in cases}) == len(cases)
    for c in cases:
        assert c["expected"] is None or c["expected"] in cat.failures
        assert c.get("scheme") is None or c["scheme"] in cat.schemes
    d = run_eval.eval_diagnose(cat, cases)
    assert d["false_alarms"] == 0 and d["wrong"] == 0
    assert d["accuracy_excl_hard"] == 1.0
    # only the deliberately hard cases are missed
    assert all(hard for *_, hard in d["misses"])


def test_eval_diagnose_counts_each_kind():
    cat = load_catalog(REAL_DATA)
    cases = [
        {"id": "ok", "message": "Aadhaar not seeded", "expected": "aadhaar_not_seeded"},
        {"id": "wrong", "message": "account dormant", "expected": "invalid_ifsc"},
        {"id": "none", "message": "hello", "expected": "invalid_ifsc", "hard": True},
        {"id": "fa", "message": "invalid IFSC", "expected": None},
        {"id": "quiet", "message": "credited", "expected": None},
    ]
    d = run_eval.eval_diagnose(cat, cases)
    assert (d["correct"], d["wrong"], d["unrecognized"], d["false_alarms"]) == (1, 1, 1, 1)
    assert d["accuracy"] == 1 / 3 and d["accuracy_excl_hard"] == 1 / 2
    assert d["false_alarm_rate"] == 0.5
