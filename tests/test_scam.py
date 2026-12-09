"""Scam check, report channels and the offline bundle (real data/ catalog)."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest

from schemegraph import mcp_server as srv
from schemegraph.loader import load_catalog
from schemegraph.scam import check_message, classify_host, find_links, find_phrase, tokens

from .conftest import FIXTURE_KB

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"


@pytest.fixture(scope="module")
def cat():
    return load_catalog(DATA)


@pytest.fixture
def real_kb(monkeypatch):
    monkeypatch.setenv("SCHEME_DATA_DIR", str(DATA))
    monkeypatch.setenv("GRAPH_BACKEND", "memory")
    srv.reset_kb()
    yield
    srv.reset_kb()


def test_tokens_canonicalise_currency_and_negation():
    assert tokens("Pay ₹500 now!") == ["pay", "rs", "500", "now"]
    assert tokens("Don't share") == ["not", "share"]
    assert tokens("OTP बताएं") == ["otp", "बताएं"]


def test_find_phrase_allows_small_gaps_and_respects_negation():
    neg = {"not", "never"}
    ph = ["share", "otp"]
    assert find_phrase(ph, tokens("share your otp please"), neg) is not None
    assert find_phrase(ph, tokens("share it with me your otp"), neg) is None
    assert find_phrase(ph, tokens("never share your otp"), neg) is None
    assert find_phrase(ph, tokens("do not share the otp"), neg) is None


def test_link_classification(cat):
    cfg = cat.scams
    assert classify_host("pmkisan.gov.in", cfg) == "official"
    assert classify_host("bit.ly", cfg) == "short"
    links = find_links("see https://pmkisan.gov.in and pm-kisan-help.com/x", cfg)
    kinds = {lk.host: lk.kind for lk in links}
    assert kinds["pmkisan.gov.in"] == "official"
    assert kinds["pm-kisan-help.com"] == "lookalike"


def test_obvious_scam_is_high_and_has_evidence(cat):
    r = check_message(cat, "Your PM-KISAN money is stuck. Share the OTP to release it.")
    assert r.risk == "high"
    hit = next(f for f in r.flags if f.id == "asks_secret_code")
    assert hit.evidence
    assert any(c.get("phone") == "1930" for c in r.report)


def test_genuine_message_has_no_flags_and_never_says_safe(cat):
    r = check_message(cat, "PM-KISAN installment credited to your account. Never share your OTP.")
    assert r.risk == "none_found"
    assert not [f for f in r.flags if f.severity in ("high", "medium")]
    assert r.advice  # always gives advice


def test_hindi_and_kannada_phrases_detected(cat):
    assert check_message(cat, "अपना OTP बताएं", "hi").risk == "high"
    assert check_message(cat, "ನಿಮ್ಮ OTP ಹೇಳಿ", "kn").risk in ("high", "medium")


def test_scam_tools_and_bundle(real_kb):
    r = srv.check_message_for_scam("pay a processing fee of rs 500 to get your loan", "en")
    assert r["notice"] == srv.NOTICE and r["check"]["risk"] in ("high", "medium")
    assert srv.check_message_for_scam("  ")["notice"] == srv.NOTICE
    ch = srv.list_report_channels("scam")
    assert {c["id"] for c in ch["channels"]} >= {"cyber_1930"}
    assert all("scam" in c["use_for"] for c in ch["channels"])
    b = srv.get_offline_bundle()
    assert b["notice"] == srv.NOTICE and len(b["version"]) == 16
    assert set(b["bundle"]) >= {"schemes", "fields", "documents", "scams", "channels"}
    assert srv.get_offline_bundle()["version"] == b["version"]  # stable


def test_scam_tool_without_scam_data_is_an_error(monkeypatch):
    monkeypatch.setenv("SCHEME_DATA_DIR", str(FIXTURE_KB))
    monkeypatch.setenv("GRAPH_BACKEND", "memory")
    srv.reset_kb()
    try:
        r = srv.check_message_for_scam("share otp")
        assert "error" in r and r["notice"] == srv.NOTICE
        assert srv.list_report_channels()["channels"] == []
    finally:
        srv.reset_kb()


def test_api_scam_routes(real_kb):
    from fastapi.testclient import TestClient
    from langgraph.checkpoint.memory import InMemorySaver

    from agents.api import create_app

    with TestClient(create_app(llm=None, transport="inprocess", checkpointer=InMemorySaver())) as c:
        _api_checks(c)


def _api_checks(c):
    r = c.post("/scam-check", json={"message": "Share OTP now", "language": "en"})
    assert r.status_code == 200 and r.json()["check"]["risk"] == "high"
    assert c.post("/scam-check", json={"message": " ", "language": "en"}).status_code == 422
    assert c.get("/channels", params={"use_for": "payment_not_received"}).json()["channels"]
    assert "bundle" in c.get("/offline/bundle").json()


def test_offline_fixtures_are_up_to_date():
    r = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "export_offline.py"), "--check"],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert r.returncode == 0, r.stderr
