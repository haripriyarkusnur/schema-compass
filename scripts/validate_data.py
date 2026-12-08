"""Validate the knowledge base before it is used or merged.

    python scripts/validate_data.py [--data-dir data]

Fails (exit 1) when:
  * the loader rejects the data (bad YAML/schema, unknown references, cycles, ...);
  * a scheme marked `verified: true` has any rule (or its own source) without a real
    source clause (empty or "TODO"), or has no `last_checked` date;
  * a failure cause marked `verified: true` has no source clause or `last_checked`;
  * data/sources.yaml or data/eval/profiles.yaml reference unknown schemes.
Unverified schemes are listed as warnings so nobody mistakes them for checked data.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import yaml

from schemegraph.loader import DataError, load_catalog


def validate(data_dir: str | Path | None = None) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    try:
        cat = load_catalog(data_dir)
    except DataError as e:
        return [str(e)], warnings
    for s in cat.schemes.values():
        todo_rules = [r.id for r in s.rules if r.source.is_todo]
        if s.verified:
            if todo_rules:
                errors.append(
                    f"{s.id}: verified: true but rules without a source clause: {', '.join(todo_rules)}"
                )
            if s.source.is_todo:
                errors.append(f"{s.id}: verified: true but the scheme source has no clause")
            if s.last_checked is None:
                errors.append(f"{s.id}: verified: true but last_checked is not set")
        else:
            warnings.append(
                f"{s.id}: NOT VERIFIED ({len(todo_rules)}/{len(s.rules)} rules have clause TODO)"
            )
    for c in cat.failures.values():
        if c.verified:
            if c.source.is_todo:
                errors.append(f"failure {c.id}: verified: true but the source has no clause")
            if c.last_checked is None:
                errors.append(f"failure {c.id}: verified: true but last_checked is not set")
        else:
            warnings.append(f"failure {c.id}: NOT VERIFIED (status wording and fix unchecked)")
    root = Path(cat.data_dir)
    sources = root / "sources.yaml"
    if sources.exists():
        for i, src in enumerate(
            (yaml.safe_load(sources.read_text(encoding="utf-8")) or {}).get("sources") or []
        ):
            if src.get("scheme_id") not in cat.schemes:
                errors.append(f"sources.yaml[{i}]: unknown scheme {src.get('scheme_id')!r}")
    profiles = root / "eval" / "profiles.yaml"
    if profiles.exists():
        for p in yaml.safe_load(profiles.read_text(encoding="utf-8"))["profiles"]:
            unknown = set(p["expected"]) - set(cat.schemes)
            if unknown:
                errors.append(f"eval profile {p['id']}: unknown schemes {sorted(unknown)}")
            bad_fields = set(p["profile"]) - set(cat.fields) if cat.fields else set()
            if bad_fields:
                errors.append(f"eval profile {p['id']}: unknown fields {sorted(bad_fields)}")
    return errors, warnings


def main() -> int:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--data-dir", default=None)
    args = ap.parse_args()
    errors, warnings = validate(args.data_dir)
    for w in warnings:
        print(f"WARNING: {w}")
    for e in errors:
        print(f"ERROR: {e}", file=sys.stderr)
    print("OK" if not errors else f"{len(errors)} error(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
