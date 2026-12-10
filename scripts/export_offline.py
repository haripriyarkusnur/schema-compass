"""Write the parity fixtures for the browser's offline engine and scam check.

    python scripts/export_offline.py [--check]

The web app can check eligibility and messages without a connection, using TypeScript
copies of the rule engine and the scam check (frontend/src/offline/). This script runs
the Python originals on every evaluation profile and message and writes what they
decided to frontend/src/offline/fixtures.json; the frontend tests require the TypeScript
copies to give exactly the same answers. --check exits 1 if the file is out of date
(tests/test_offline.py runs it), so changing a rule or the engine without regenerating
fails CI.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

import yaml  # noqa: E402

from agents.fields import CoercionError, coerce  # noqa: E402
from agents.intake import rank_missing_fields  # noqa: E402
from schemegraph import engine  # noqa: E402
from schemegraph import mcp_server as srv  # noqa: E402
from schemegraph.kb import InMemoryKB  # noqa: E402
from schemegraph.loader import load_catalog  # noqa: E402
from schemegraph.scam import check_message  # noqa: E402

OUT = ROOT / "frontend" / "src" / "offline" / "fixtures.json"

# Extra profiles beyond the eval set: empty, partial, odd types, boundaries.
EXTRA_PROFILES = [
    {},
    {"age": 40},
    {"age": 41, "has_savings_bank_account": True},
    {"age": "35", "is_income_tax_payer": False},
    {"age": 18, "has_daughter": True, "daughter_age": 9},
    {"has_daughter": True, "daughter_age": 10, "ssy_accounts_in_family": 2},
    {"owns_cultivable_land": "yes"},
]
EXTRA_MESSAGES = [
    "",
    "Pay ₹500 registration fee now",
    "never share your otp",
    "visit www.pmkisan.gov.in and https://bit.ly/abc, also kisan-help.com/apply.",
    "OTP share mat karo",
]
# (field id, raw answer) pairs for the answer-coercion parity check.
COERCE_CASES = [
    ("age", "35"),
    ("age", 35),
    ("age", "३५ साल"),
    ("age", "೪೦"),
    ("age", "35.5"),
    ("age", "-3"),
    ("age", "30 or 40"),
    ("age", True),
    ("age", "1,200"),
    ("age", ""),
    ("monthly_pension", "2500.75"),
    ("monthly_pension", "Rs 3,000"),
    ("monthly_pension", 0),
    ("has_daughter", "yes"),
    ("has_daughter", "Haan"),
    ("has_daughter", "हाँ"),
    ("has_daughter", "ಇಲ್ಲ"),
    ("has_daughter", "No."),
    ("has_daughter", False),
    ("has_daughter", "maybe"),
    ("gender", "Female"),
    ("gender", " male "),
    ("gender", "x"),
    ("state", " Karnataka "),
    ("state", "   "),
    ("nonexistent", "1"),
]


def build() -> dict:
    cat = load_catalog(ROOT / "data")
    kb = InMemoryKB(cat)
    srv.reset_kb()
    bundle = srv.get_offline_bundle()
    profiles = [
        p["profile"]
        for p in yaml.safe_load((ROOT / "data/eval/profiles.yaml").read_text(encoding="utf-8"))[
            "profiles"
        ]
    ] + EXTRA_PROFILES
    held_variants = [[], ["aadhaar", "bank_passbook"]]
    engine_cases = []
    for i, profile in enumerate(profiles):
        held = held_variants[i % 2]
        ds = engine.evaluate_all(kb, profile, held)
        groups = engine.group_by_status(ds)
        engine_cases.append(
            {
                "profile": profile,
                "held": held,
                "decisions": [d.model_dump(mode="json") for d in ds],
                "deadlines": [d.model_dump(mode="json") for d in engine.deadlines(kb, profile, ds)],
                "near_misses": [n.model_dump(mode="json") for n in engine.near_misses(kb, profile)],
                "ranked_missing": rank_missing_fields(
                    {k: [d.model_dump(mode="json") for d in v] for k, v in groups.items()}
                ),
            }
        )
    messages = [
        c["message"]
        for c in yaml.safe_load((ROOT / "data/eval/scam_cases.yaml").read_text(encoding="utf-8"))[
            "cases"
        ]
    ] + EXTRA_MESSAGES
    scam_cases = []
    for m in messages:
        r = check_message(cat, m) if m.strip() else None
        scam_cases.append(
            {
                "message": m,
                "risk": r.risk if r else "none_found",
                "flags": [{"id": f.id, "evidence": f.evidence} for f in r.flags] if r else [],
                "links": [lk.model_dump() for lk in r.links] if r else [],
            }
        )
    specs = {f["id"]: f for f in bundle["bundle"]["fields"]}
    coerce_cases = []
    for fid, raw in COERCE_CASES:
        try:
            if fid not in specs:
                raise CoercionError("unknown field")
            out = {"ok": True, "value": coerce(specs[fid], raw)}
        except CoercionError:
            out = {"ok": False}
        coerce_cases.append({"field": fid, "raw": raw, **out})
    return {
        "coerce": coerce_cases,
        "version": bundle["version"],
        "bundle": bundle["bundle"],
        "engine": engine_cases,
        "scam": scam_cases,
    }


def render() -> str:
    return json.dumps(build(), ensure_ascii=False, indent=1, sort_keys=True) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true", help="fail if the fixtures are stale")
    args = ap.parse_args()
    text = render()
    if args.check:
        current = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
        if current != text:
            print(f"{OUT} is out of date: run python scripts/export_offline.py", file=sys.stderr)
            return 1
        print("offline fixtures up to date")
        return 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, encoding="utf-8", newline="\n")
    print(f"wrote {OUT} ({len(text) // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
