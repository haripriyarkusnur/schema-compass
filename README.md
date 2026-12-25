# scheme-compass

**"Which Indian welfare schemes can I get?" → an ordered, cited action plan.**

scheme-compass is a knowledge graph of welfare schemes, the documents they need and the offices
that issue them, plus a deterministic rule engine over it. It is exposed as an **MCP server**,
wrapped in a **multi-agent assistant** (English / हिन्दी / ಕನ್ನಡ) and a mobile-first web app. It
also has a **document pre-flight check** (does the name on your Aadhaar match your passbook?) and
a measurable **evaluation benchmark**.

![Landing page: a compass dial whose rings are schemes and whose needle is your age](docs/img/landing.png)

![Results for an example farmer: 7 schemes, with deadlines](docs/img/results.png)

<p>
  <img src="docs/img/my-page.png" width="58%" alt="My page: next step, counts, sharing and backup" />
  <img src="docs/img/phone-kannada.png" width="24%" alt="The same page on a phone in Kannada" />
</p>

**Try it in one tap:** the landing page has three made-up families (a farmer, a street vendor, a
grandmother) that go through the same rules as everyone else. Using the app needs a free
account (name, email, password), which also keeps saved answers in step between devices. The
landing page can be seen without one. To put it online, see [docs/DEPLOY.md](docs/DEPLOY.md).

Finding out you are eligible is not where people get stuck. The money often fails to arrive:
documents don't match, Aadhaar isn't linked to the bank account, e-KYC is pending, or an age
window closes. So scheme-compass also covers what happens after eligibility:

* **Deadline alerts.** Windows that close with time ("APY: join before you turn 41, within 3
  years"; "SSY: open the account before your daughter turns 10"). These come straight from
  the rules, soonest first.
* **"Didn't get your money?" diagnosis.** Paste the status message from the portal, bank SMS or
  receipt (`Aadhaar not seeded`, `eKYC Status: No`, `account dormant` ...). It is matched to a
  known cause with an ordered fix and the office to visit. A message it doesn't recognise is
  reported as not recognised, never guessed.
* **Helper mode.** Many applications are filled in by Common Service Centre operators, ASHA workers
  or a relative. Helpers keep several families separate on one device, see whose deadline is
  closest, and print a one-page checklist per family in English, Hindi or Kannada.
* **Whole-household check.** List everyone who lives together. Each person is checked for their
  own schemes. Family schemes (PM-KISAN, SSY: one application per family) are decided once,
  with the first eligible member named as the applicant. Rules such as "nobody in the family
  pays income tax" are checked for every member. Facts like "has a daughter" come from the
  member list, so nobody is asked them twice.
* **Read aloud.** Replies, questions, deadlines, the plan and fixes can be read aloud in the
  chosen language with the device's own voice. The button is hidden if the device has no voice
  for that language.
* **One language at a time.** Tapping English, हिन्दी or ಕನ್ನಡ changes everything at once,
  including scheme names, rules, documents and the conversation so far, without asking the
  server again. What people typed and passages quoted from official sources stay as written.
* **Application tracker and document wallet.** Record "I've applied" with the reference number
  and track the status (applied, approved, paid, rejected). Mark the documents the family
  already has, with expiry dates. Reminders say when to check the status again, when an
  application has waited long enough to ask at the office, and when a document is about to
  expire. Wallet documents count as held when the plan is made.
* **"Show the officer" proof card.** For each eligible scheme, a full-screen card (or a printed
  page) that lists every rule met, with the answer given and the source for each rule. If the
  rules are not verified, it carries a plain **UNVERIFIED** stamp. It is evidence to discuss
  with the office, never a decision.
* **AI that reads and explains, never decides.** Ask a question about any scheme and get an
  answer from official documents with citations (RAG). The rule result can be explained in
  simple Hindi, Kannada or English. Typed messages like "I'm 36 and farm my own land" become
  answers you confirm, and a photo of an Aadhaar card or passbook fills in the document check.
  Details below.
* **Helper impact report.** On the Families page: families helped, people checked, benefits
  found, applications made, approved and paid, steps done, and families needing a follow-up.
  It holds counts only, never names or answers, so it can be copied or printed for a
  supervisor.
* **Works offline.** The scheme rules, questions, scam signs and report channels are saved on
  the device. With no connection, answers are checked on the phone by a TypeScript copy of the
  rule engine; 112 parity tests require it to give exactly the Python engine's answers. A
  banner says so, and the answers are sent to the server when the connection returns. A
  service worker keeps the app itself available. Making a new plan, AI features and the
  failure diagnosis still need a connection; a saved plan stays visible.
* **"Is this a scam?"** Paste an SMS or WhatsApp message, or write what a caller said. The
  check runs on the device, so the message is not sent anywhere. It looks for the signs listed
  in `data/scams.yaml`: requests for an OTP or PIN, fees to "release" a benefit, remote-access
  apps, threats, prizes, KYC traps, middlemen, and short or look-alike links. Each sign is
  shown with the words that triggered it; "never share your OTP" is advice, not a request.
  It ends with how to report (1930, cybercrime.gov.in, Chakshu). Finding nothing is reported
  as "no known warning signs", **never as safe**.
* **Complaint letters.** For a payment not received, an application pending too long or
  rejected, a bribe demanded, or fraud: a polite letter in English, Hindi or Kannada, built
  from fixed templates on the device (so it works offline). Nothing is invented. Facts come
  from what the person types or their tracked application, and anything missing prints as a
  blank line to fill in by hand. Print, copy or share it, with where to send it (CPGRAMS,
  1930). Reminders and the tracker link straight to a prefilled letter.

* **My page: one next step, and the plan goes with you.** Shows the single most useful thing to do
  now. The plan can be sent on WhatsApp (schemes and steps only, never the answers), follow-ups
  go into any calendar as an `.ics` file, and a backup file moves everything to another phone.
  Restoring runs the rules again, so an edited file cannot show a false "eligible". "Delete
  everything" clears the browser and the server's copy.
* **Explore: life map, what if, document map, compare.** The same rules, re-run on the device on changed
  copies of the person's answers. Nothing is predicted:
  * *Life map*: each scheme across ages 0 to 90 with every other answer kept the same, so a
    person sees which windows are open now, which close soon ("APY closes in 7 years") and
    which open later ("Ayushman Vay Vandana at 70").
  * *What if*: each yes/no answer is flipped and re-checked ("open a bank account: +5 schemes,
    Jan Dhan closes"). Answers the person can change are marked, and changes can be combined.
  * *Document map*: the scheme → document → prerequisite-document graph, coloured by the
    person's own results, with "get this document next" (the missing document needed by the
    most schemes still open). It is a list on phones.
  * *Compare*: up to three schemes side by side, with every rule checked against the answers.

How this compares with myScheme, Haqdarshak and Jugalbandi, including where they are stronger:
[docs/COMPARISON.md](docs/COMPARISON.md).

### AI, used only to read and explain

Eligibility always comes from the rule engine. The model (Claude, via `ANTHROPIC_API_KEY`) only
reads and explains, and every output is checked before it is shown:

| Feature | Where | Guard |
|---|---|---|
| **Ask about a scheme** (RAG) | each scheme card | Answers only from indexed official documents (PM-KISAN operational guidelines, PIB factsheets, MyGov pages), with numbered citations. It refuses when the passages don't answer or when the answer cites none of them. **Without a key** it shows the relevant passages themselves. |
| **Explain in simple words** | eligible / not-eligible scheme cards | The model must restate the engine's verdict; if it differs, its text is discarded. A rule it skips keeps the engine's wording. |
| **Understand free text** | chat | "I'm 36, we farm our own land" becomes proposed answers, each shown with the user's own words. Nothing is saved until the person confirms; values whose quoted words are not in the message are dropped. |
| **Scan a document photo** | Documents | The model transcribes the photo first; a field is kept only if it appears in that transcript. Long ID numbers are masked, and the photo is never stored. The filled form is for the person to check. |

Build the source index once (needs internet; about 80 MB embedding model on first run):

```bash
python scripts/ingest.py        # -> .chroma/ (git-ignored)
```

> [!WARNING]
> **The seed data is UNVERIFIED.** The 13 seeded central schemes (PM-KISAN, Sukanya Samriddhi,
> Atal Pension, PMJJBY, PMSBY, PM-SYM, PM-KMY, Jan Dhan, Ayushman Vay Vandana (70+), IGNOAPS,
> PMMVY, PM SVANidhi, Ujjwala) have every rule marked `clause: TODO` and `verified: false`. They
> encode commonly cited criteria and **must be checked against the official guidelines** before
> anyone relies on them. The failure causes in `data/failures.yaml` are seeded the same way:
> `verified: false`, `clause: TODO`, and generic wording rather than official status text. The app
> says so on every screen and in every API response.

## Design principles

1. **Eligibility is decided by a deterministic rule engine over the graph, never by LLM free text.**
   LLMs are used only to (a) extract a profile from conversation, (b) extract fields from document
   text, and (c) explain results in plain language, with citations.
2. **Unknown is not "no".** A missing profile value is `unknown`; the scheme is `needs_info`, and
   the assistant asks for exactly those fields, one or two at a time. Nothing is guessed.
3. **Every rule carries its source** (`url` + `clause`), and every decision ships with a
   rule-by-rule trace. Unverified rules are flagged in the UI.
4. **Guardrails on the LLM:** extracted profile values must quote their evidence from the user's
   own words; document fields must appear verbatim in the document text; RAG answers must cite
   retrieved passages or the system refuses.

## Architecture

```mermaid
flowchart LR
    subgraph Data["Knowledge base (YAML, git-reviewed)"]
        Y1[schemes/*.yaml<br/>rules + sources]
        Y2[documents.yaml<br/>docs + offices]
        Y3[fields.yaml<br/>questions en/hi/kn]
        Y4[sources.yaml]
    end

    subgraph Core["schemegraph (Python)"]
        L[loader<br/>validation] --> KB{{KnowledgeBase}}
        KB --> MEM[(networkx<br/>in-memory)]
        KB --> NEO[(Neo4j<br/>Cypher)]
        E[rule engine<br/>eligible / needs_info / ineligible<br/>near misses, conflicts, plan]
        P[preflight<br/>name / dob / gender / address]
        R[RAG<br/>Chroma + citations]
    end

    Y1 & Y2 & Y3 --> L
    Y4 --> ING[scripts/ingest.py] --> R
    Y4 --> PW[scripts/policy_watch.py<br/>flags changed sources]
    E --> KB
    P --> KB

    MCP[[MCP server<br/>FastMCP stdio<br/>11 tools]] --> E & P & R

    subgraph Agents["Multi-agent app (LangGraph supervisor)"]
        U[intake: understand] -->|eligibility| EL[eligibility] --> ASK[intake: ask<br/>missing fields only]
        U -->|plan| EL2[eligibility] --> PL[planner]
        U -->|documents| DOC[document agent]
        U -->|why?| EX[explainer]
    end
    Agents -- MCP client --> MCP
    Agents -. extraction / explanation only .-> LLM[(Claude via<br/>Anthropic API)]
    API[FastAPI<br/>/chat /documents/preflight<br/>/schemes /health] --> Agents
    UI[React + Vite<br/>chat · results · plan · documents] --> API
    CD[Claude Desktop /<br/>any MCP client] --> MCP
```

The agents **only** talk to the knowledge graph through MCP tools (a stdio client in production,
MCP's in-memory transport in tests); none of them import the engine.

## Repository layout

```
src/schemegraph/     models, loader, kb (memory + Neo4j), engine (+ deadlines), preflight, diagnose, scam,
                     graph + Cypher export,
                     mcp_server, llm wrapper, rag/
src/agents/          intake, eligibility, planner, documents, explainer, LangGraph supervisor, FastAPI
data/                documents.yaml, fields.yaml, schemes/*.yaml (+ _template.yaml), failures.yaml,
                     scams.yaml, channels.yaml, sources.yaml, eval/
eval/                run_eval.py, make_preflight_cases.py, thresholds.yaml, results.md
scripts/             validate_data.py, load_neo4j.py, ingest.py, policy_watch.py,
                     export_offline.py (parity fixtures for the browser engine)
                     export_text.py (Hindi/Kannada texts for the app, from data/translations.yaml)
frontend/            React + Vite + TypeScript app; src/offline/ = engine + scam check ports
tests/               pytest suite on synthetic fixtures (tests/fixtures/kb)
```

## Setup

Requirements: Python 3.11+, Node 20+ (for the frontend), optionally Docker (for Neo4j).

```bash
python -m venv .venv
# Windows:  .venv\Scripts\activate        macOS/Linux:  source .venv/bin/activate
pip install -e ".[all]"
cp .env.example .env          # then fill in ANTHROPIC_API_KEY if you have one
```

Without an API key everything still runs: the engine, MCP server, pre-flight on typed fields, and
the chat with tap-to-answer questions (or `field=value` messages). Free-text understanding,
document-text extraction, LLM explanations and the LLM baseline need `ANTHROPIC_API_KEY`
(`LLM_MODEL` defaults to `claude-sonnet-5-5`).

### Check the data, run the tests and the benchmark

```bash
python scripts/validate_data.py      # fails if a verified scheme has a rule without a source clause
pytest -q                            # Neo4j parity test is skipped unless Neo4j is reachable
python eval/run_eval.py              # writes eval/results.md and the table below
python eval/run_eval.py --baseline   # + vector-RAG/LLM baseline (needs API key and an ingested index)
```

### Run the backend (FastAPI + agents)

```bash
uvicorn agents.api:app --reload --port 8000 --env-file .env
# GET http://localhost:8000/health
```

(`--env-file` loads `.env`; the MCP server subprocess inherits the same environment.)

The app spawns the MCP server itself over stdio (`MCP_TRANSPORT=stdio`). Conversation state is
persisted per `session_id` in `STATE_DB` (SQLite, LangGraph checkpointer).

| Endpoint | Purpose |
|---|---|
| `POST /chat` `{session_id, message, language?, answers?, saved_profile?}` | one conversational turn; returns reply, profile, grouped results, questions, plan. `saved_profile` is used only when the server no longer has the session |
| `DELETE /chat/{session_id}` | delete the server's copy of a conversation |
| `POST /documents/preflight` `{documents:[{text \| fields, doc_type?, subject?}], scheme_ids?}` | extract (LLM) and cross-check documents |
| `GET /schemes`, `GET /documents`, `GET /fields` | catalog |
| `POST /eligibility`, `POST /plan` | direct engine calls (via MCP) for the UI |
| `POST /household` `{members:[{id, name, relation, profile}], shared?, held_documents?}` | whole-household check (422 on invalid input) |
| `POST /diagnose`, `GET /failures` | failure diagnosis and the cause catalog |
| `POST /ai/ask` `{scheme_id, question, language}` | question answered from official sources with citations, or refused (works without a key: passages only) |
| `POST /ai/explain` `{scheme_id, profile, held_documents?, language}` | plain-language explanation; `ok: false` when the model contradicted the engine |
| `POST /ai/understand` `{message, language, pending?}` | proposed answers with evidence, for confirmation (nothing saved) |
| `POST /ai/scan` `{image_base64, media_type, doc_type?}` | document photo -> transcript and fields that appear in it (IDs masked) |
| `POST /scam-check` `{message, language}` | warning signs with evidence, link checks, advice, report channels (the app normally checks on the device) |
| `GET /channels?use_for=` | official report / grievance channels |
| `POST /auth/signup`, `/auth/login`, `/auth/logout`, `GET /auth/me` | account: scrypt password hash, HttpOnly session cookie |
| `GET`/`PUT /account/data`, `DELETE /account` | the saved inputs (never results), refused with 409 if another device saved first; delete everything |
| `GET /offline/bundle` | rules, fields, documents, scam signs and channels with a version hash, for offline use |
| `GET /health` | MCP reachability, LLM configured, document index present, backend |

### Run the frontend

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173, proxies /api -> http://localhost:8000
npm test             # Vitest
npm run build
```

### Run the MCP server on its own

```bash
python -m schemegraph.mcp_server          # stdio; SCHEME_DATA_DIR / GRAPH_BACKEND from env
```

## MCP server

`python -m schemegraph.mcp_server` runs a FastMCP server (pinned `mcp>=1.2,<2`) over stdio:

| Tool | What it does |
|---|---|
| `list_schemes(level?, state?)` | schemes with `verified` flag and source |
| `get_scheme(scheme_id)` | full record: rules with sources, documents, prerequisites, conflicts |
| `list_fields(field_ids?)` / `list_documents()` | vocabulary: field types + questions (en/hi/kn), documents + offices |
| `find_eligible_schemes(profile, held_documents?)` | eligible / needs_info / ineligible + missing fields with questions |
| `explain_decision(scheme_id, profile)` | rule-by-rule trace with sources |
| `list_near_misses(profile)` | schemes failing exactly one rule, with `fixable` |
| `check_household_eligibility(household)` | every member checked; `per: household` schemes once with a named applicant; `every_member` rules across the household; questions attributed to the member who must answer |
| `list_deadlines(profile)` | eligibility windows that close with time (upper-bound rules on `increases_yearly` fields), soonest first |
| `get_prerequisites(scheme_id)` | transitive prerequisite schemes and documents (dependency order) |
| `plan_application_path(scheme_ids, held_documents?, enrolled_schemes?)` | ordered steps: documents → prerequisites → apply |
| `preflight_check(documents, scheme_ids?)` | cross-document consistency + missing required documents |
| `diagnose_problem(message, scheme_id?, language?)` | status message → known cause, ordered fix steps with offices, matched phrases as evidence; or `recognized: false` |
| `list_failure_causes(language?)` | the failure catalog (id, title, stage, schemes, `verified`) |
| `explain_with_sources(question, scheme_id)` | cited answer from indexed official sources, or a refusal |
| `check_message_for_scam(message, language?)` | deterministic fraud warning signs, each with the words or link that triggered it; `none_found` never means safe |
| `list_report_channels(use_for?, language?)` | official places to report fraud or send a grievance |
| `get_offline_bundle()` | everything needed to decide and check messages without a connection, plus a version hash |

Every response includes a `notice`: data may be incomplete, check the `verified` flag, and confirm
with the issuing office.

### Claude Desktop config

Add this to `claude_desktop_config.json` (Windows: `%APPDATA%\Claude\claude_desktop_config.json`,
macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`), adjusting paths:

```json
{
  "mcpServers": {
    "scheme-compass": {
      "command": "C:\\path\\to\\scheme-compass\\.venv\\Scripts\\python.exe",
      "args": ["-m", "schemegraph.mcp_server"],
      "env": {
        "SCHEME_DATA_DIR": "C:\\path\\to\\scheme-compass\\data",
        "GRAPH_BACKEND": "memory"
      }
    }
  }
}
```

On macOS/Linux use `/path/to/scheme-compass/.venv/bin/python`.

## Neo4j backend (optional)

```bash
docker compose up -d neo4j                      # bolt://localhost:7687, neo4j / schemecompass
NEO4J_PASSWORD=schemecompass python scripts/load_neo4j.py --reset
GRAPH_BACKEND=neo4j NEO4J_PASSWORD=schemecompass python -m schemegraph.mcp_server
NEO4J_PASSWORD=schemecompass pytest tests/test_neo4j_parity.py -rs
```

`Neo4jKB` implements the same `KnowledgeBase` interface as the in-memory backend: lookups and
graph traversals (document and prerequisite closures) are Cypher queries, and rule evaluation stays
in Python, so both backends must give identical decisions and plans. The parity test checks this on
every eval profile, and CI runs it against a Neo4j service container. `python scripts/load_neo4j.py
--dry-run` prints the Cypher.

## RAG explanations and the policy watcher

```bash
python scripts/ingest.py              # fetch data/sources.yaml -> chunk by section -> Chroma (.chroma/)
python scripts/policy_watch.py --report policy_watch_report.md
```

RAG only explains; it never decides. Each chunk keeps `scheme_id`, `url` and `section` metadata.
`explain_with_sources` refuses when nothing relevant is retrieved, when the model answers
`NOT_IN_SOURCES`, or when its answer cites no retrieved passage. The policy watcher re-fetches every
source URL (sources.yaml plus each scheme's and rule's `source.url`), hashes the *extracted text*
and flags schemes whose sources changed so a human can re-verify them. It changes nothing
automatically.

`data/sources.yaml` lists official explanatory documents: the PM-KISAN operational
guidelines, PIB factsheets for SSY and APY, and MyGov scheme pages. They are not the legal
notifications. Add the gazette notifications and scheme rules when you verify the rules.
Retrieval expands common question words ("excluded" → "exclusion", "apply" → "enrolment")
and ignores passages shorter than 60 characters (page navigation).

## Docker

One container with the web app, the API and the MCP server ([docs/DEPLOY.md](docs/DEPLOY.md)):

```bash
docker build -t scheme-compass . && docker run -p 8000:8000 scheme-compass   # http://localhost:8000
```

Or with Neo4j and nginx:

```bash
docker compose --profile app up --build     # api :8000, web :8080, neo4j :7474/:7687
```

## Evaluation

`python eval/run_eval.py` scores the engine on 51 hand-labelled profiles (139 decisions),
optionally compares it with a plain vector-RAG + LLM baseline that has no graph, and measures the
pre-flight checker on 60 synthetic document pairs with injected mismatches, and the failure
diagnosis on 36 synthetic status messages (29 with a known cause, 7 that must raise nothing), and the scam check on 22 fraud and 14 genuine messages. CI fails if the numbers
drop below `eval/thresholds.yaml`. Details, misses and caveats: [eval/results.md](eval/results.md).

<!-- EVAL:START -->
_Generated by `python eval/run_eval.py` on 2026-12-16._

**Eligibility** (51 profiles x 13 schemes = 139 decisions; labels hand-derived from the **unverified** seed rules, see caveats)

| System | Accuracy | ab_pmjay_senior | atal_pension | ignoaps | pm_kisan | pm_kmy | pm_svanidhi | pm_sym | pm_ujjwala | pmjdy | pmjjby | pmmvy | pmsby | sukanya_samriddhi |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Graph rule engine | 100.0% (139/139) | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| Vector RAG + LLM (no graph) | n/a (skipped: run with --baseline (needs ANTHROPIC_API_KEY and an ingested index)) | | | | | | | | | | | | | |

**Document pre-flight** (60 synthetic cases with injected mismatches)

| Precision | Recall | F1 | Severity agreement | TP / FP / FN |
|---|---|---|---|---|
| 100.0% | 100.0% | 100.0% | 92.5% | 40 / 0 / 0 |

**Failure diagnosis** (29 synthetic status messages with a known cause, 7 that should raise nothing)

| Top-1 accuracy | Excluding hard cases | Not recognised | Wrong cause | False alarms |
|---|---|---|---|---|
| 93.1% (27/29) | 100.0% | 2 | 0 | 0/7 |

**Scam check** (22 synthetic fraud messages, 14 genuine bank/scheme messages)

| Detected (high/medium) | Excluding hard cases | False alarms on genuine |
|---|---|---|
| 90.9% (20/22) | 100.0% | 0/14 |
<!-- EVAL:END -->

**Read the caveats before quoting these numbers.** The eligibility labels were written by hand from
the same unverified seed rules the engine executes. So 100% means the engine applies the encoded
rules faithfully (boundaries, unknown handling, a failed rule outranking unknown fields); it says
nothing about real-world correctness. The pre-flight set is synthetic. Its hard cases (initials,
transliteration variants, an added middle name) show where the string-similarity heuristic is
stricter than a clerk would be. The diagnosis messages are also synthetic, written by the same
person who wrote the phrase list, so that accuracy is optimistic. Its two `hard` cases (a Hindi
message, and "UID" used for Aadhaar) are kept on purpose to show what phrase matching misses.

## What is and isn't tested

* Tested offline in CI: engine, loader validation, graph/Cypher export, preflight, MCP over real
  stdio and in-memory transports, agents and FastAPI with a mocked LLM, RAG with an offline
  embedding, policy watcher with a fake fetcher, frontend components (Vitest), Neo4j parity (CI
  service container).
* Not covered by automated tests: live Claude calls (extraction quality, explanation quality, the
  LLM baseline's accuracy) and live government websites (they change, and some block automated
  clients).

## Limitations and next steps

* Seed rules are unverified, and there are 13 central schemes and no state schemes yet. See [CONTRIBUTING.md](CONTRIBUTING.md) to add more.
* Rule explanations are generated in English; questions and UI chrome are localized
  (Hindi/Kannada wording needs native review).
* Rules are flat conjunctions; schemes with OR-groups need a richer rule model (e.g. `any_of`
  groups).
* Household relations are relative to the person filling in the form. Derived facts ("has a
  daughter", the youngest daughter's age) are worked out for them and their spouse only.
  For `every_member` rules, every member is asked, including children (e.g. "did they pay
  income tax?"). That is safe but repetitive; a per-field age cut-off would shorten it.
* The tracker's reminder cadence (check every 30 days, ask at the office after 90) is a UX
  choice, not an official processing time.
* The proof card shows the engine's rule explanations, which are in English, and the sources
  as recorded in the data. While rules are `clause: TODO` it can only point to the scheme's
  site, not to a clause.
* The source index is English. Typed Hindi/Kannada questions are translated before
  searching when a model is configured; without one, only the suggested questions (which
  search in English) work well in those languages.
* AI explanations and answers need an Anthropic API key and send the question, the
  engine's decision for that scheme, or the document photo to the model provider. Without
  a key these features are hidden, except "Ask about a scheme", which shows passages.
* Read aloud depends on the voices installed on the device. Many phones have no Kannada voice;
  the button is then hidden rather than reading in the wrong language.
* Name matching is string-based; transliteration-aware matching would cut false errors.
* Failure diagnosis matches English phrases. The next step is to collect real status messages
  from portals and banks (with the people affected) and to add Hindi/Kannada phrasings.
* Scheme names, benefits and office names come from the data in English, so a Hindi or Kannada
  checklist still shows them in English.
* The offline engine is a second implementation of the rules. Parity tests on every
  evaluation profile keep it identical, and a test fails if the fixtures are stale
  (`python scripts/export_offline.py` regenerates them after a rule or engine change).
  Offline, typed sentences are not understood (only a short reply to a single question),
  and every-member household rules are not available.
* The scam check matches listed phrases, so a new wording will be missed. A clean result is
  shown as "no known signs", never "safe". The scam messages in the benchmark are synthetic,
  written by the same person as the phrase list. Report channels are `verified: false`.
* Complaint letters are a plain format, not a legal form, and the Hindi/Kannada wording needs
  native review. The default addressee is generic; the person should name the actual office.
* The sign-in requirement is in the web app. The rule and chat endpoints of the API itself do
  not check for an account; only `/account` does.
* An account syncs answers, applications, documents and household; ticked plan steps are not
  synced. Emails are not verified and passwords cannot be reset, because the app sends no
  email. Saved answers are not encrypted in the database.

## License

MIT. Scheme names belong to the Government of India; this project is not affiliated with any
government body.
