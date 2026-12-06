"""Policy watcher: re-fetch every official source, hash its content and flag schemes
whose sources changed so a human can re-verify them.

    python scripts/policy_watch.py [--state data/policy_watch_state.json] [--report policy_watch_report.md]

Watched URLs = data/sources.yaml + every scheme's source.url + every rule's source.url.
The hash is over the *extracted text* (not raw HTML) to ignore session tokens/markup noise.
Exit code: 0 no change, 2 changes detected (or first run with --strict), 1 fetch errors only.
Nothing is modified automatically: flagged schemes keep their data until a human reviews them.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import UTC, datetime
from pathlib import Path

from schemegraph.loader import load_catalog
from schemegraph.rag.sources import SourceSpec, extract_chunks, fetch, load_sources


def watched_urls(data_dir: str | None = None) -> dict[str, set[str]]:
    """url -> scheme ids that depend on it."""
    cat = load_catalog(data_dir)
    urls: dict[str, set[str]] = {}
    sources_file = Path(cat.data_dir) / "sources.yaml"
    if sources_file.exists():
        for s in load_sources(sources_file):
            urls.setdefault(s.url, set()).add(s.scheme_id)
    for s in cat.schemes.values():
        urls.setdefault(s.source.url, set()).add(s.id)
        for r in s.rules:
            urls.setdefault(r.source.url, set()).add(s.id)
    return urls


def text_hash(url: str, content: bytes, content_type: str) -> str:
    chunks = extract_chunks(SourceSpec(scheme_id="_", url=url), content, content_type)
    text = "\n".join(c.text for c in chunks) or content.decode("utf-8", "replace")
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def run(state_path: Path, data_dir: str | None = None, fetcher=fetch) -> dict:
    previous = json.loads(state_path.read_text(encoding="utf-8")) if state_path.exists() else {}
    now = datetime.now(UTC).isoformat(timespec="seconds")
    current, changed, new, errors = {}, [], [], []
    for url, schemes in sorted(watched_urls(data_dir).items()):
        try:
            content, ctype = fetcher(url)
            h = text_hash(url, content, ctype)
        except Exception as e:  # noqa: BLE001 - keep going, report at the end
            errors.append({"url": url, "schemes": sorted(schemes), "error": str(e)})
            if url in previous:
                current[url] = previous[url]
            continue
        current[url] = {"hash": h, "checked_at": now}
        if url not in previous:
            new.append({"url": url, "schemes": sorted(schemes)})
        elif previous[url]["hash"] != h:
            changed.append(
                {
                    "url": url,
                    "schemes": sorted(schemes),
                    "previous_check": previous[url]["checked_at"],
                }
            )
    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps(current, indent=2), encoding="utf-8")
    flagged = sorted({s for c in changed for s in c["schemes"]})
    return {
        "checked_at": now,
        "changed": changed,
        "new": new,
        "errors": errors,
        "flagged_schemes": flagged,
    }


def to_markdown(result: dict) -> str:
    lines = [f"# Policy watch report ({result['checked_at']})", ""]
    if result["flagged_schemes"]:
        lines += ["**Re-verify these schemes:** " + ", ".join(result["flagged_schemes"]), ""]
    else:
        lines += ["No source changes detected.", ""]
    for title, key in (
        ("Changed", "changed"),
        ("Newly watched", "new"),
        ("Fetch errors", "errors"),
    ):
        if result[key]:
            lines.append(f"## {title}")
            for item in result[key]:
                extra = f" - {item['error']}" if "error" in item else ""
                lines.append(f"- {item['url']} ({', '.join(item['schemes'])}){extra}")
            lines.append("")
    return "\n".join(lines)


def main() -> int:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--state", default="data/policy_watch_state.json")
    ap.add_argument("--report", default=None)
    ap.add_argument("--data-dir", default=None)
    args = ap.parse_args()
    result = run(Path(args.state), args.data_dir)
    md = to_markdown(result)
    print(md)
    if args.report:
        Path(args.report).write_text(md, encoding="utf-8")
    if result["changed"]:
        return 2
    return 1 if result["errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
