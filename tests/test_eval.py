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
    assert 30 <= len(profiles) <= 50
    assert len({p["id"] for p in profiles}) == len(profiles)
    schemes = set(load_catalog(REAL_DATA).schemes)
    for p in profiles:
        assert set(p["expected"]) == schemes
        assert set(p["expected"].values()) <= set(run_eval.STATUSES)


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
