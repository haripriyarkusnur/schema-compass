"""Evaluation benchmark.

    python eval/run_eval.py [--baseline] [--no-readme]

(a) Graph engine: accuracy of per-scheme status on data/eval/profiles.yaml.
(b) Baseline: plain vector-RAG + LLM, no graph (--baseline; skipped without
    ANTHROPIC_API_KEY or an ingested Chroma index).
(c) Preflight: precision / recall of findings on data/eval/preflight_cases.yaml.
(d) Diagnosis: top-1 accuracy and false alarms on data/eval/diagnose_cases.yaml.
(e) Scam check: detection and false alarms on data/eval/scam_cases.yaml.

Writes eval/results.md and embeds the table in README.md between EVAL markers.
Exits non-zero if the graph engine (or preflight) falls below eval/thresholds.yaml.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from schemegraph import engine  # noqa: E402
from schemegraph.diagnose import diagnose  # noqa: E402
from schemegraph.kb import InMemoryKB  # noqa: E402
from schemegraph.loader import load_catalog  # noqa: E402
from schemegraph.preflight import preflight  # noqa: E402
from schemegraph.scam import check_message  # noqa: E402

STATUSES = ("eligible", "needs_info", "ineligible")
RESULTS_MD = ROOT / "eval" / "results.md"
README = ROOT / "README.md"
START, END = "<!-- EVAL:START -->", "<!-- EVAL:END -->"


def load_profiles(path: Path | None = None) -> list[dict]:
    path = path or ROOT / "data" / "eval" / "profiles.yaml"
    return yaml.safe_load(path.read_text(encoding="utf-8"))["profiles"]


def load_diagnose_cases(path: Path | None = None) -> list[dict]:
    path = path or ROOT / "data" / "eval" / "diagnose_cases.yaml"
    return yaml.safe_load(path.read_text(encoding="utf-8"))["cases"]


def load_scam_cases(path: Path | None = None) -> list[dict]:
    path = path or ROOT / "data" / "eval" / "scam_cases.yaml"
    return yaml.safe_load(path.read_text(encoding="utf-8"))["cases"]


def eval_scam(catalog, cases: list[dict]) -> dict:
    """A scam must be flagged high or medium; a genuine message must not be."""
    scams = [c for c in cases if c["scam"]]
    genuine = [c for c in cases if not c["scam"]]
    detected = easy_detected = false_alarms = 0
    misses = []
    for c in cases:
        risk = check_message(catalog, c["message"]).risk
        flagged = risk in ("high", "medium")
        if c["scam"] and flagged:
            detected += 1
            easy_detected += not c.get("hard")
        elif not c["scam"] and flagged:
            false_alarms += 1
            misses.append((c["id"], c["message"], "genuine", risk, False))
        elif c["scam"]:
            misses.append((c["id"], c["message"], "scam", risk, bool(c.get("hard"))))
    easy = [c for c in scams if not c.get("hard")]
    return {
        "cases": len(cases),
        "scams": len(scams),
        "genuine": len(genuine),
        "detected": detected,
        "detection": detected / len(scams) if scams else 0.0,
        "detection_excl_hard": easy_detected / len(easy) if easy else 0.0,
        "false_alarms": false_alarms,
        "false_alarm_rate": false_alarms / len(genuine) if genuine else 0.0,
        "misses": misses,
    }


def eval_diagnose(catalog, cases: list[dict]) -> dict:
    """Top-1 cause accuracy on messages that have a cause; false alarms on ones that don't."""
    pos = [c for c in cases if c["expected"]]
    neg = [c for c in cases if not c["expected"]]
    correct = easy_correct = unrecognized = wrong = false_alarms = 0
    misses = []
    for c in cases:
        d = diagnose(catalog, c["message"], c.get("scheme"))
        top = d.matches[0].cause_id if d.matches else None
        if c["expected"]:
            if top == c["expected"]:
                correct += 1
                easy_correct += not c.get("hard")
                continue
            if top is None:
                unrecognized += 1
            else:
                wrong += 1
        elif top is None:
            continue
        else:
            false_alarms += 1
        misses.append((c["id"], c["message"], c["expected"], top, bool(c.get("hard"))))
    easy = [c for c in pos if not c.get("hard")]
    return {
        "cases": len(cases),
        "positives": len(pos),
        "negatives": len(neg),
        "accuracy": correct / len(pos) if pos else 1.0,
        "accuracy_excl_hard": easy_correct / len(easy) if easy else 1.0,
        "correct": correct,
        "unrecognized": unrecognized,
        "wrong": wrong,
        "false_alarms": false_alarms,
        "false_alarm_rate": false_alarms / len(neg) if neg else 0.0,
        "misses": misses,
    }


def load_preflight_cases(path: Path | None = None) -> list[dict]:
    path = path or ROOT / "data" / "eval" / "preflight_cases.yaml"
    return yaml.safe_load(path.read_text(encoding="utf-8"))["cases"]


# --------------------------------------------------------------------------- scoring


def score(predictions: dict[tuple[str, str], str], profiles: list[dict]) -> dict:
    total = correct = 0
    per_scheme: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    confusion: Counter[tuple[str, str]] = Counter()
    errors = []
    for p in profiles:
        for sid, exp in p["expected"].items():
            pred = predictions.get((p["id"], sid))
            if pred is None:
                continue
            total += 1
            ok = pred == exp
            correct += ok
            per_scheme[sid][0] += ok
            per_scheme[sid][1] += 1
            confusion[(exp, pred)] += 1
            if not ok:
                errors.append(
                    {"profile": p["id"], "scheme": sid, "expected": exp, "predicted": pred}
                )
    return {
        "accuracy": correct / total if total else 0.0,
        "correct": correct,
        "total": total,
        "per_scheme": {k: v[0] / v[1] for k, v in sorted(per_scheme.items())},
        "confusion": confusion,
        "errors": errors,
    }


def predict_engine(kb, profiles: list[dict]) -> dict[tuple[str, str], str]:
    out = {}
    for p in profiles:
        for d in engine.evaluate_all(kb, p["profile"], scheme_ids=list(p["expected"])):
            out[(p["id"], d.scheme_id)] = d.status.value
    return out


# --------------------------------------------------------------------------- baseline


class BaselineVerdict(BaseModel):
    status: Literal["eligible", "needs_info", "ineligible"]
    reason: str


BASELINE_SYSTEM = """You decide whether a person is eligible for an Indian government scheme
using ONLY the provided excerpts from official pages. Answer:
- eligible: every eligibility condition in the excerpts is met by the profile;
- ineligible: the profile clearly fails at least one condition;
- needs_info: the profile does not state something needed to decide.
Profile fields that are absent are unknown; do not assume them."""


def predict_baseline(
    profile: dict, scheme_id: str, scheme_name: str, store, llm, k: int = 6
) -> str:
    """Plain vector-RAG + LLM with no knowledge graph or rule engine."""
    chunks = store.query(
        f"{scheme_name} eligibility criteria who can apply age conditions exclusions",
        scheme_id,
        k=k,
    )
    context = (
        "\n\n".join(f"[{i}] ({c.url} - {c.section})\n{c.text}" for i, c in enumerate(chunks, 1))
        or "(no excerpts found)"
    )
    msg = (
        f"Scheme: {scheme_name}\n\nExcerpts:\n{context}\n\n"
        f"Applicant profile (JSON):\n{json.dumps(profile, ensure_ascii=False)}"
    )
    verdict = llm.complete_json(
        BASELINE_SYSTEM, [{"role": "user", "content": msg}], BaselineVerdict
    )
    return verdict.status


def run_baseline(kb, profiles: list[dict]) -> tuple[dict | None, str]:
    if not os.environ.get("ANTHROPIC_API_KEY"):
        return None, "skipped: ANTHROPIC_API_KEY is not set"
    try:
        from schemegraph.llm import AnthropicLLM, model_name
        from schemegraph.rag.store import SourceStore
    except ImportError as e:
        return None, f"skipped: missing dependency ({e})"
    store = SourceStore()
    if store.count() == 0:
        return None, "skipped: Chroma index is empty (run scripts/ingest.py first)"
    llm = AnthropicLLM()
    names = {s.id: s.name for s in kb.list_schemes()}
    preds = {}
    for p in profiles:
        for sid in p["expected"]:
            preds[(p["id"], sid)] = predict_baseline(p["profile"], sid, names[sid], store, llm)
    return preds, f"ran with {model_name()} over {store.count()} indexed chunks"


# --------------------------------------------------------------------------- preflight


def eval_preflight(cases: list[dict]) -> dict:
    tp = fp = fn = 0
    sev_agree = sev_total = 0
    per_injection: dict[str, list[int]] = defaultdict(lambda: [0, 0])  # [cases fully right, cases]
    misses = []
    for c in cases:
        result = preflight(c["documents"])
        got = {}
        for f in result.findings:
            # most severe finding per field
            if f.field not in got or f.severity == "error":
                got[f.field] = f.severity
        exp = {e["field"]: e["severity"] for e in c["expected"]}
        for field in set(got) | set(exp):
            if field in got and field in exp:
                tp += 1
                sev_total += 1
                sev_agree += got[field] == exp[field]
                if got[field] != exp[field]:
                    misses.append(
                        (c["id"], field, f"severity {got[field]} (expected {exp[field]})")
                    )
            elif field in got:
                fp += 1
                misses.append((c["id"], field, f"false alarm ({got[field]})"))
            else:
                fn += 1
                misses.append((c["id"], field, "missed"))
        right = set(got) == set(exp) and all(got[k] == exp[k] for k in exp)
        per_injection[c["injection"]][0] += right
        per_injection[c["injection"]][1] += 1
    precision = tp / (tp + fp) if tp + fp else 1.0
    recall = tp / (tp + fn) if tp + fn else 1.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {
        "cases": len(cases),
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "severity_agreement": sev_agree / sev_total if sev_total else 1.0,
        "per_injection": dict(sorted(per_injection.items())),
        "misses": misses,
    }


# --------------------------------------------------------------------------- report


def pct(x: float) -> str:
    return f"{100 * x:.1f}%"


def render(
    engine_score: dict,
    baseline_score: dict | None,
    baseline_note: str,
    pf: dict,
    n_profiles: int,
    dg: dict | None = None,
    sc: dict | None = None,
) -> str:
    schemes = list(engine_score["per_scheme"])
    lines = [
        f"_Generated by `python eval/run_eval.py` on {date.today().isoformat()}._",
        "",
        f"**Eligibility** ({n_profiles} profiles x {len(schemes)} schemes = {engine_score['total']} decisions; "
        "labels hand-derived from the **unverified** seed rules, see caveats)",
        "",
        "| System | Accuracy | " + " | ".join(schemes) + " |",
        "|---|---|" + "---|" * len(schemes),
        f"| Graph rule engine | {pct(engine_score['accuracy'])} ({engine_score['correct']}/{engine_score['total']}) | "
        + " | ".join(pct(engine_score["per_scheme"][s]) for s in schemes)
        + " |",
    ]
    if baseline_score:
        lines.append(
            f"| Vector RAG + LLM (no graph) | {pct(baseline_score['accuracy'])} ({baseline_score['correct']}/{baseline_score['total']}) | "
            + " | ".join(pct(baseline_score["per_scheme"].get(s, 0)) for s in schemes)
            + " |"
        )
    else:
        lines.append(
            f"| Vector RAG + LLM (no graph) | n/a ({baseline_note}) |" + " |" * len(schemes)
        )
    lines += [
        "",
        f"**Document pre-flight** ({pf['cases']} synthetic cases with injected mismatches)",
        "",
        "| Precision | Recall | F1 | Severity agreement | TP / FP / FN |",
        "|---|---|---|---|---|",
        f"| {pct(pf['precision'])} | {pct(pf['recall'])} | {pct(pf['f1'])} | {pct(pf['severity_agreement'])} | "
        f"{pf['tp']} / {pf['fp']} / {pf['fn']} |",
    ]
    if dg:
        lines += [
            "",
            f"**Failure diagnosis** ({dg['positives']} synthetic status messages with a known cause, "
            f"{dg['negatives']} that should raise nothing)",
            "",
            "| Top-1 accuracy | Excluding hard cases | Not recognised | Wrong cause | False alarms |",
            "|---|---|---|---|---|",
            f"| {pct(dg['accuracy'])} ({dg['correct']}/{dg['positives']}) | {pct(dg['accuracy_excl_hard'])} | "
            f"{dg['unrecognized']} | {dg['wrong']} | {dg['false_alarms']}/{dg['negatives']} |",
        ]
    if sc:
        lines += [
            "",
            f"**Scam check** ({sc['scams']} synthetic fraud messages, {sc['genuine']} genuine bank/scheme messages)",
            "",
            "| Detected (high/medium) | Excluding hard cases | False alarms on genuine |",
            "|---|---|---|",
            f"| {pct(sc['detection'])} ({sc['detected']}/{sc['scams']}) | {pct(sc['detection_excl_hard'])} | "
            f"{sc['false_alarms']}/{sc['genuine']} |",
        ]
    return "\n".join(lines)


def render_details(engine_score, baseline_score, baseline_note, pf, dg=None) -> str:
    out = [
        "",
        "## Details",
        "",
        "### Pre-flight by injection type",
        "",
        "| Injection | Cases fully correct |",
        "|---|---|",
    ]
    for inj, (ok, n) in pf["per_injection"].items():
        out.append(f"| {inj} | {ok}/{n} |")
    out += ["", "### Pre-flight misses", ""]
    out += [f"- `{cid}` {field}: {why}" for cid, field, why in pf["misses"]] or ["- none"]
    if dg:
        out += ["", "### Diagnosis misses", ""]
        out += [
            f'- `{cid}`{" (hard)" if hard else ""} "{msg}": expected {exp}, got {got or "not recognised"}'
            for cid, msg, exp, got, hard in dg["misses"]
        ] or ["- none"]
    out += ["", "### Engine errors", ""]
    out += [
        f"- {e['profile']} / {e['scheme']}: expected {e['expected']}, got {e['predicted']}"
        for e in engine_score["errors"]
    ] or ["- none"]
    out += ["", "### Baseline", "", f"- {baseline_note}"]
    if baseline_score:
        out += ["", "Confusion (expected -> predicted):", ""]
        out += [f"- {e} -> {p}: {n}" for (e, p), n in sorted(baseline_score["confusion"].items())]
    out += [
        "",
        "## Caveats (read before quoting these numbers)",
        "",
        "- The eligibility labels were written by hand from the same **unverified** seed rules the engine",
        "  executes, so engine accuracy measures implementation fidelity (boundaries, unknown handling,",
        "  fail-dominates-unknown), not real-world correctness. Re-derive labels from official sources.",
        "- The baseline sees whatever `scripts/ingest.py` indexed. With only scheme home pages indexed it",
        "  is handicapped; index the official guideline PDFs for a fair comparison.",
        "- The pre-flight set is synthetic and small; the `hard_name_variant` cases (initials,",
        "  transliteration, abbreviations) show where the string-similarity heuristic disagrees with a clerk.",
        "- The diagnosis messages are synthetic and were written by the same author as the phrase list, so",
        "  accuracy is optimistic. The `hard` cases (Hindi text, synonyms like UID) show what phrase",
        "  matching misses; real status messages copied from portals would make this benchmark meaningful.",
    ]
    return "\n".join(out)


def update_readme(table: str) -> None:
    if not README.exists():
        return
    text = README.read_text(encoding="utf-8")
    block = f"{START}\n{table}\n{END}"
    if START in text and END in text:
        before, rest = text.split(START, 1)
        _, after = rest.split(END, 1)
        text = before + block + after
    else:
        text = text.rstrip() + "\n\n## Evaluation\n\n" + block + "\n"
    README.write_text(text, encoding="utf-8")


def main() -> int:
    for stream in (sys.stdout, sys.stderr):  # Windows consoles default to cp1252
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument(
        "--baseline",
        action="store_true",
        help="also run the vector-RAG + LLM baseline (costs API calls)",
    )
    ap.add_argument("--no-readme", action="store_true")
    ap.add_argument(
        "--no-write", action="store_true", help="do not write results.md / README (CI check only)"
    )
    args = ap.parse_args()

    kb = InMemoryKB(load_catalog(ROOT / "data"))
    profiles = load_profiles()
    engine_score = score(predict_engine(kb, profiles), profiles)

    if args.baseline:
        preds, baseline_note = run_baseline(kb, profiles)
    else:
        preds, baseline_note = (
            None,
            "skipped: run with --baseline (needs ANTHROPIC_API_KEY and an ingested index)",
        )
    baseline_score = score(preds, profiles) if preds else None

    pf = eval_preflight(load_preflight_cases())
    dg = eval_diagnose(load_catalog(ROOT / "data"), load_diagnose_cases())
    sc = eval_scam(load_catalog(ROOT / "data"), load_scam_cases())
    table = render(engine_score, baseline_score, baseline_note, pf, len(profiles), dg, sc)
    details = render_details(engine_score, baseline_score, baseline_note, pf, dg)
    print(table)
    print(details)

    if not args.no_write:
        RESULTS_MD.write_text(
            "# Evaluation results\n\n" + table + "\n" + details + "\n",
            encoding="utf-8",
        )
        if not args.no_readme:
            update_readme(table)

    th = yaml.safe_load((ROOT / "eval" / "thresholds.yaml").read_text(encoding="utf-8"))
    failures = []
    if engine_score["accuracy"] < th["engine_accuracy_min"]:
        failures.append(
            f"engine accuracy {engine_score['accuracy']:.3f} < {th['engine_accuracy_min']}"
        )
    if pf["recall"] < th["preflight_recall_min"]:
        failures.append(f"preflight recall {pf['recall']:.3f} < {th['preflight_recall_min']}")
    if pf["precision"] < th["preflight_precision_min"]:
        failures.append(
            f"preflight precision {pf['precision']:.3f} < {th['preflight_precision_min']}"
        )
    if pf["severity_agreement"] < th.get("preflight_severity_agreement_min", 0):
        failures.append(
            f"preflight severity agreement {pf['severity_agreement']:.3f} < {th['preflight_severity_agreement_min']}"
        )
    if dg["accuracy"] < th.get("diagnose_accuracy_min", 0):
        failures.append(f"diagnosis accuracy {dg['accuracy']:.3f} < {th['diagnose_accuracy_min']}")
    if dg["false_alarm_rate"] > th.get("diagnose_false_alarm_max", 1):
        failures.append(
            f"diagnosis false-alarm rate {dg['false_alarm_rate']:.3f} > {th['diagnose_false_alarm_max']}"
        )
    if sc["detection"] < th.get("scam_detection_min", 0):
        failures.append(f"scam detection {sc['detection']:.3f} < {th['scam_detection_min']}")
    if sc["false_alarm_rate"] > th.get("scam_false_alarm_max", 1):
        failures.append(
            f"scam false-alarm rate {sc['false_alarm_rate']:.3f} > {th['scam_false_alarm_max']}"
        )
    if failures:
        print("\nREGRESSION: " + "; ".join(failures), file=sys.stderr)
        return 1
    print("\nNo regression against eval/thresholds.yaml.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
