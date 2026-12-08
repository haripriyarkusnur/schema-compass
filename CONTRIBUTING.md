# Contributing

Thanks for helping! Most contributions will be **adding or verifying schemes**. Wrong eligibility
data can cost someone a benefit, so the bar for data is higher than for code.

## Adding a scheme

1. Copy `data/schemes/_template.yaml` to `data/schemes/<scheme_id>.yaml` (files starting with `_`
   are ignored by the loader).
2. Fill in `id`, `name`, `level` (`central` / `state`, plus `state` for state schemes), `benefit`,
   `required_documents`, `prerequisite_schemes`, `conflicts_with`.
3. Write one rule per eligibility condition or exclusion:
   - `field` must be declared in `data/fields.yaml`. Add new fields there with a `type`, a plain
     `description` and the question in `en`, `hi` and `kn`.
   - ops: `eq ne in not_in lt lte gt gte is_true is_false`. Exclusions are usually `is_false`.
   - `fixable: true` only if the applicant can realistically change it (e.g. opening a bank
     account). Fixable failures are shown as near misses.
4. **Every rule needs a source.** `source.url` must be an official government page or PDF, and
   `source.clause` must name the exact paragraph/section (e.g. `"Operational Guidelines 2023, para 4.1(b)"`).
   Until you have that, write `clause: TODO`.
5. New documents or offices go in `data/documents.yaml`; `requires_documents` expresses that one
   document needs another first (e.g. a bank passbook needs Aadhaar). Cycles are rejected.
6. Add the scheme's official guideline URLs to `data/sources.yaml` so the RAG explainer and the
   policy watcher can use them.
7. Add or extend profiles in `data/eval/profiles.yaml` that hit each new rule, **including the
   boundary values**, with expected statuses derived from the official text.

## Verifying a scheme (`verified: true`)

Set `verified: true` only when **all** of the following hold:

- every rule has a real `source.clause` (no `TODO`), and the scheme's own `source.clause` is set;
- you checked each rule against the current official document, not a news article or a third-party
  site;
- `last_checked` is set to the date you checked (`YYYY-MM-DD`).

`scripts/validate_data.py` enforces the mechanical part and CI runs it:

```bash
python scripts/validate_data.py
```

In the pull request, link the official documents and quote the clauses you relied on, so a reviewer
can check them.

## Adding or verifying a failure cause

The "Didn't get your money?" diagnosis reads `data/failures.yaml` (the template is at the top of
that file). The most useful contribution is a **real status message** that someone was shown,
with any personal details (names, account and Aadhaar numbers) removed:

1. Add its wording to `match` of the right cause, or add a new cause. A phrase matches when its
   words appear in order, with at most two other words in between.
2. Add the message to `data/eval/diagnose_cases.yaml` with the expected cause. Also add a similar
   message that must **not** match (for example `eKYC Status: Yes`), because false alarms send
   people to the wrong office.
3. To set `verified: true`, cite the official FAQ or circular in `source.clause` and set
   `last_checked`. `scripts/validate_data.py` enforces this.
4. Run `pytest` and `python eval/run_eval.py`.

## When a source changes

`scripts/policy_watch.py` flags schemes whose source pages changed. Re-check the flagged rules,
update the data and `last_checked`. If you can't re-verify right away, set `verified: false`.

## Code changes

```bash
pip install -e ".[all]"
ruff check src tests eval scripts && ruff format src tests eval scripts
pytest -q
python eval/run_eval.py          # must not fall below eval/thresholds.yaml
cd frontend && npm test && npm run build
```

Ground rules that reviews will hold you to:

- Eligibility decisions come only from `schemegraph.engine`. LLMs may extract and explain, never decide.
- Missing data stays `unknown` and is asked for; never default it.
- Agents call MCP tools; they do not import the engine.
- Tests use the synthetic fixtures in `tests/fixtures/kb`, not the real seed data (except tests that
  specifically check the real data loads).
