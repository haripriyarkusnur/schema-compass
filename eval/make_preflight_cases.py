"""Generate data/eval/preflight_cases.yaml: synthetic document pairs with injected
mismatches and the finding a careful human reviewer would expect.

    python eval/make_preflight_cases.py

The expected labels encode *what a clerk would want flagged*, not what our heuristic
happens to do. Some cases (initials, common abbreviations) are deliberately hard so
the report shows real weaknesses. Identities are fictional.
"""

from __future__ import annotations

from pathlib import Path

import yaml

OUT = Path(__file__).resolve().parents[1] / "data" / "eval" / "preflight_cases.yaml"

PEOPLE = [
    {
        "name": "Ravi Kumar",
        "dob": "14/03/1988",
        "gender": "Male",
        "address": "12 MG Road, Mysuru, Karnataka 570001",
    },
    {
        "name": "Lakshmi Devi",
        "dob": "02/11/1975",
        "gender": "Female",
        "address": "House 4, Ward 7, Hubballi, Dharwad, Karnataka 580020",
    },
    {
        "name": "Mohammed Irfan Shaikh",
        "dob": "21/07/1992",
        "gender": "Male",
        "address": "Plot 9, Station Road, Gulbarga, Karnataka 585101",
    },
    {
        "name": "Sunita Yadav",
        "dob": "05/01/1983",
        "gender": "Female",
        "address": "Village Rampur, Tehsil Sadar, Gorakhpur, Uttar Pradesh 273001",
    },
]

# (injection id, function(person) -> second document's fields, expected findings, note)
INJECTIONS = [
    ("clean", lambda p: dict(p), [], "identical documents"),
    ("case_punct", lambda p: {**p, "name": p["name"].upper() + "."}, [], "case/punctuation only"),
    ("dob_reformat", lambda p: {**p, "dob": _iso(p["dob"])}, [], "same date, ISO format"),
    ("year_only", lambda p: {**p, "dob": p["dob"][-4:]}, [], "year of birth only, same year"),
    (
        "address_abbrev",
        lambda p: {**p, "address": " ".join(p["address"].split()[:4])},
        [],
        "shortened address",
    ),
    (
        "name_reorder",
        lambda p: {**p, "name": " ".join(reversed(p["name"].split()))},
        [("name", "warning")],
        "surname first",
    ),
    (
        "name_typo",
        lambda p: {**p, "name": _typo(p["name"])},
        [("name", "warning")],
        "one-letter spelling slip",
    ),
    (
        "name_other_person",
        lambda p: {**p, "name": "Prakash Rao"},
        [("name", "error")],
        "a different person",
    ),
    (
        "dob_day_month_swap",
        lambda p: {**p, "dob": _swap(p["dob"])},
        [("dob", "error")],
        "day/month swapped",
    ),
    (
        "dob_year_off",
        lambda p: {**p, "dob": p["dob"][:-1] + str((int(p["dob"][-1]) + 1) % 10)},
        [("dob", "error")],
        "wrong year",
    ),
    (
        "gender_flip",
        lambda p: {**p, "gender": "Female" if p["gender"] == "Male" else "Male"},
        [("gender", "error")],
        "gender differs",
    ),
    ("gender_abbrev", lambda p: {**p, "gender": p["gender"][0]}, [], "M/F abbreviation"),
    (
        "address_moved",
        lambda p: {**p, "address": "Flat 22, Lake View Apartments, Whitefield, Bengaluru 560066"},
        [("address", "warning")],
        "different address",
    ),
    (
        "name_and_dob",
        lambda p: {**p, "name": "Prakash Rao", "dob": _swap(p["dob"])},
        [("name", "error"), ("dob", "error")],
        "two problems at once",
    ),
]

# Hard, realistic cases a clerk would treat as a *warning* (probably same person).
HARD = [
    ("Ravi Kumar", "R. Kumar", [("name", "warning")], "initial instead of first name"),
    (
        "Mohammed Irfan Shaikh",
        "Mohd Irfan Shaikh",
        [("name", "warning")],
        "common abbreviation Mohd",
    ),
    ("Lakshmi Devi", "Laxmi Devi", [("name", "warning")], "transliteration variant"),
    ("Sunita Yadav", "Sunita Devi Yadav", [("name", "warning")], "middle name added"),
]


def _iso(d: str) -> str:
    dd, mm, yyyy = d.split("/")
    return f"{yyyy}-{mm}-{dd}"


def _swap(d: str) -> str:
    dd, mm, yyyy = d.split("/")
    return f"{mm}/{dd}/{yyyy}"


def _typo(name: str) -> str:
    first, *rest = name.split()
    i = len(first) // 2
    first = first[:i] + ("e" if first[i] != "e" else "a") + first[i + 1 :]
    return " ".join([first, *rest])


def build() -> list[dict]:
    cases = []
    for p in PEOPLE:
        for inj, fn, expected, note in INJECTIONS:
            cases.append(
                {
                    "id": f"{inj}-{p['name'].split()[0].lower()}",
                    "injection": inj,
                    "note": note,
                    "documents": [
                        {"doc_type": "aadhaar", "fields": dict(p)},
                        {"doc_type": "bank_passbook", "fields": fn(p)},
                    ],
                    "expected": [{"field": f, "severity": s} for f, s in expected],
                }
            )
    by_name = {p["name"]: p for p in PEOPLE}
    for i, (a, b, expected, note) in enumerate(HARD, start=1):
        p = by_name[a]
        cases.append(
            {
                "id": f"hard-{i}",
                "injection": "hard_name_variant",
                "note": note,
                "documents": [
                    {"doc_type": "aadhaar", "fields": dict(p)},
                    {"doc_type": "bank_passbook", "fields": {**p, "name": b}},
                ],
                "expected": [{"field": f, "severity": s} for f, s in expected],
            }
        )
    return cases


def main() -> None:
    header = (
        "# GENERATED by eval/make_preflight_cases.py - do not edit by hand.\n"
        "# Synthetic, fictional identities with injected mismatches. `expected` is what a\n"
        "# careful reviewer would want flagged (field + severity), not what the checker does.\n"
    )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        header + yaml.safe_dump({"cases": build()}, allow_unicode=True, sort_keys=False),
        encoding="utf-8",
    )
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
