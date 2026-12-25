# 2-minute demo script

**Setup (before the demo):** backend `uvicorn agents.api:app --port 8000`, frontend `npm run dev`
in `frontend/`, browser at http://localhost:5173 at phone width (DevTools device toolbar).
Optionally `ANTHROPIC_API_KEY` set for free-text chat; without it, use the answer buttons.
Have Claude Desktop configured with the MCP server (README) in a second window.

| Time | Show | Say |
|---|---|---|
| 0:00 | Signed in beforehand: chat screen, notice bar | "Scheme Compass answers *which welfare schemes can I get?* with an ordered plan. Notice the banner: the data is seed data, unverified, and the app never hides that." |
| 0:10 | Switch language to हिन्दी, then back | "One tap changes everything, including the conversation so far." |
| 0:20 | Type: *"I'm 34, a farmer with land in my name, I have a savings account and don't pay income tax"* (or tap answers) | "An LLM only *extracts* facts, and every value must quote the user's words. Eligibility is decided by a deterministic rule engine over a knowledge graph." |
| 0:40 | Point at the follow-up questions | "It asks only for what the engine reports as missing, two at a time. Unknown is never treated as no." Answer them with the buttons. |
| 0:55 | **Results** tab, expand PM-KISAN | "Eligible / needs info / not eligible. Each expands to a rule-by-rule trace with its source link, and the *Not verified* badge shows these rules haven't been checked against the official clause yet." |
| 1:10 | **Plan** tab → *Make my plan* | "An ordered checklist: documents first in dependency order (Aadhaar before the bank passbook, deduplicated across schemes), then prerequisite schemes, then applications, each with its issuing office." |
| 1:25 | **Documents** tab: Aadhaar name *Ravi Kumar*, DOB 14/03/1988; passbook name *Kumar Ravi*, DOB 03/14/1988 → *Check* | "Pre-flight catches what gets forms rejected: reordered name is a warning, the day/month swap is an error." |
| 1:40 | Claude Desktop: *"Using scheme-compass, plan PM-KISAN and APY; I already have Aadhaar."* | "The same engine is an MCP server, so any MCP client can use it. Every response carries the notice." |
| 1:50 | `eval/results.md` | "And it's measured: 139 labelled decisions, an LLM-only baseline, and precision/recall for pre-flight, with the caveats spelled out. CI fails on regression." |
