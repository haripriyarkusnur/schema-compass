from __future__ import annotations

import sys

from .conftest import FIXTURE_KB, ROOT

sys.path.insert(0, str(ROOT / "scripts"))
import policy_watch  # noqa: E402


def test_flags_changed_sources(tmp_path):
    state = tmp_path / "state.json"
    pages = {}

    def fetcher(url):
        return pages.get(url, b"<html><body><p>Same text</p></body></html>"), "text/html"

    first = policy_watch.run(state, str(FIXTURE_KB), fetcher)
    assert first["changed"] == [] and len(first["new"]) > 0

    pages["https://example.org/bank"] = b"<html><body><p>Rules changed!</p></body></html>"
    second = policy_watch.run(state, str(FIXTURE_KB), fetcher)
    assert second["flagged_schemes"] == ["bank_scheme"]
    assert "Re-verify these schemes" in policy_watch.to_markdown(second)


def test_markup_only_changes_ignored(tmp_path):
    state = tmp_path / "state.json"
    html = [b"<html><body><p>Text</p><script>var t=1</script></body></html>"]
    policy_watch.run(state, str(FIXTURE_KB), lambda u: (html[0], "text/html"))
    html[0] = b"<html><body><p>Text</p><script>var t=2</script></body></html>"
    assert (
        policy_watch.run(state, str(FIXTURE_KB), lambda u: (html[0], "text/html"))["changed"] == []
    )


def test_fetch_errors_reported(tmp_path):
    def boom(url):
        raise OSError("offline")

    r = policy_watch.run(tmp_path / "s.json", str(FIXTURE_KB), boom)
    assert r["errors"] and r["changed"] == []
