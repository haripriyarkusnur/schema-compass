"""Fetch the official sources in data/sources.yaml and index them into Chroma.

    python scripts/ingest.py [--sources data/sources.yaml] [--only pm_kisan] [--from-dir saved_pages/]

--from-dir reads previously saved files named <scheme_id>.html / <scheme_id>.pdf instead of
fetching (useful when a government site blocks automated clients).
Env: CHROMA_DIR (default .chroma), RAG_EMBEDDINGS (default | hash).
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from schemegraph.rag.sources import extract_chunks, fetch, load_sources
from schemegraph.rag.store import SourceStore


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--sources", default=None)
    ap.add_argument("--only", action="append", help="scheme id(s) to ingest")
    ap.add_argument("--from-dir", default=None)
    args = ap.parse_args()

    store = SourceStore()
    failures = 0
    for spec in load_sources(args.sources):
        if args.only and spec.scheme_id not in args.only:
            continue
        try:
            if args.from_dir:
                path = next(Path(args.from_dir).glob(f"{spec.scheme_id}.*"))
                content, ctype = path.read_bytes(), ("pdf" if path.suffix == ".pdf" else "html")
            else:
                content, ctype = fetch(spec.url)
            chunks = extract_chunks(spec, content, ctype)
            store.delete_url(spec.url)
            n = store.add(chunks)
            print(f"[ok]   {spec.scheme_id:<20} {spec.url}  ->  {n} chunks")
        except Exception as e:  # noqa: BLE001 - report and continue with the other sources
            failures += 1
            print(f"[fail] {spec.scheme_id:<20} {spec.url}  ->  {e}", file=sys.stderr)
    print(f"Index now holds {store.count()} chunks at {store.path}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
