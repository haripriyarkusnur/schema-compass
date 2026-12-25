"""Write the texts the web app needs to show everything in one language.

    python scripts/export_text.py [--check]

Collects data/translations.yaml, the questions in data/fields.yaml and the reply templates
of the chat (src/agents/i18n.py) into frontend/src/dataText.json. --check exits 1 if the
file is out of date or a text has no Hindi or Kannada (tests/test_translations.py runs it).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

import yaml  # noqa: E402

from agents.i18n import T  # noqa: E402

DATA = ROOT / "data"
OUT = ROOT / "frontend" / "src" / "dataText.json"


def _load(path: Path) -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def shown_texts() -> list[str]:
    """Every English text in the scheme and document data that people see."""
    out: list[str] = []
    for path in sorted((DATA / "schemes").glob("*.yaml")):
        if path.name.startswith("_"):
            continue
        s = _load(path)
        out += [s["name"], s["benefit"], *(r["description"] for r in s["rules"])]
    docs = _load(DATA / "documents.yaml")
    out += [x["name"] for x in docs["offices"] + docs["documents"]]
    return list(dict.fromkeys(t for t in out if t))


def missing() -> list[str]:
    have = {t["en"]: t for t in _load(DATA / "translations.yaml")["texts"]}
    return [t for t in shown_texts() if not (have.get(t, {}).get("hi") and have[t].get("kn"))]


def render() -> str:
    fields = _load(DATA / "fields.yaml")["fields"]
    docs = _load(DATA / "documents.yaml")["documents"]
    data = {
        "texts": _load(DATA / "translations.yaml")["texts"],
        "questions": {f["id"]: f["question"] for f in fields if f.get("question")},
        "documents": {d["id"]: d["name"] for d in docs},
        "templates": T,
    }
    return json.dumps(data, ensure_ascii=False, indent=1) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true", help="fail if stale or incomplete")
    args = ap.parse_args()
    if gaps := missing():
        print("no Hindi/Kannada in data/translations.yaml for:", *gaps, sep="\n  ", file=sys.stderr)
        return 1
    text = render()
    if args.check:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            print(f"{OUT} is out of date: run python scripts/export_text.py", file=sys.stderr)
            return 1
        return 0
    OUT.write_text(text, encoding="utf-8", newline="\n")
    print(f"wrote {OUT} ({len(text) // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
