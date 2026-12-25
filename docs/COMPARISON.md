# How scheme-compass compares

Several tools already help people in India find welfare schemes. This page says what each one
does well, where scheme-compass is weaker, and the few things it does that the others do not.
Facts about other products come from the public sources linked at the end (checked December
2026); they may have changed since.

## The short version

| | **myScheme** (Govt. of India) | **Haqdarshak** | **Jugalbandi** (Microsoft, AI4Bharat, OpenNyAI) | **scheme-compass** |
|---|---|---|---|---|
| What it is | National scheme catalogue with an eligibility questionnaire | App used by trained local agents, who help people apply | WhatsApp chatbot that answers questions about schemes | Rule engine + knowledge graph, with a web app and an MCP server |
| Schemes covered | Very many: 1,000+ central and state (published counts vary by date) | Thousands | About 170 (at launch, 2023) | **13 central schemes**, rules not yet verified |
| Languages | Many Indian languages | 14+ | About 10, by text and voice | English, Hindi, Kannada (text and read-aloud) |
| How eligibility is decided | Yes/no questions per scheme | Rules engine on a decision tree, run by an agent | A large language model reading scheme text | Deterministic rules, each with its source; a model never decides |
| Works offline | No | Yes, the rules run in the app | No | Yes, a browser copy of the engine with 112 parity tests against the server |
| Shows *why*, rule by rule | Partly | Agent explains | Free-text answer | Every rule with the answer given and its source; printable "show the officer" card |
| After eligibility | Links to the application | Agents help apply and track, for a fee | — | Ordered plan of documents and offices, deadlines, application tracker, payment-failure diagnosis, complaint letters |
| Cost to the citizen | Free | Small service fee to the agent | Free | Free |

## Where the others are clearly stronger

* **Coverage.** myScheme and Haqdarshak cover thousands of schemes, including state schemes.
  scheme-compass has 13, and every rule is still marked unverified. This is the biggest gap.
* **People on the ground.** Haqdarshak's agents go door to door, collect documents and submit
  applications. Software alone does not replace that. scheme-compass's helper mode (several
  families on one device, impact report) is built *for* such helpers, but it does not supply them.
* **Voice and reach.** Jugalbandi works inside WhatsApp, by voice, in about ten languages.
  scheme-compass is a web app in three languages.

## What scheme-compass does that we did not find elsewhere

1. **A decision you can check.** Eligibility comes from written rules over a knowledge graph.
   Each rule carries its official source, and each decision ships with a rule-by-rule trace.
   A language model is used only to read and explain, and its output is checked against the
   engine before it is shown (see the README). An LLM chatbot can be fluent and still wrong;
   here a wrong answer can be traced to one line of YAML and fixed.
2. **Unknown is not "no".** A missing answer gives "need more information" and one targeted
   question. It never gives a guessed yes or no.
3. **Explore: the same rules, seen from three angles** (new):
   * **Life map.** Each scheme across ages 0 to 90, with everything else the person said kept
     the same: which windows are open now, which close soon ("APY closes in 7 years"), and which
     open later ("Ayushman Vay Vandana at 70").
   * **What if.** Every yes/no answer is flipped and re-checked, so the person sees, for
     example, that opening a bank account would open five schemes and close Jan Dhan. They can
     combine changes and watch the count.
   * **Document map.** The scheme→document→prerequisite-document graph, coloured by the
     person's own results, with "get this document next": the missing document needed by the
     most schemes still open to them.

   All three re-run the same engine on the device: no new model, nothing predicted.
4. **What happens after "eligible".** Most tools stop at the list of schemes. Money is often
   lost later: documents that don't match (pre-flight check), Aadhaar not seeded (diagnosis
   from the status message), deadlines that close with age (alerts), a payment that never
   arrives (complaint letter in three languages).
5. **Scam check on the device.** Pasted SMS or WhatsApp messages are checked for known fraud
   signs without being sent anywhere. Finding nothing is reported as "no known warning signs",
   never as "safe".
6. **An MCP server.** The same engine is available as tools for any MCP client (Claude Desktop,
   other agents), so other assistants can use rule-checked answers instead of guessing.
7. **Measured.** An evaluation set with hand-labelled cases checks the engine, the document
   pre-flight, the failure diagnosis and the scam check, and CI fails if any score drops
   (`eval/results.md`).

## Sources

* myScheme: [About myScheme](https://www.myscheme.gov.in/about), [FAQs](https://www.myscheme.gov.in/faqs),
  [Digital India: myScheme](https://www.digitalindia.gov.in/initiative/myscheme/)
* Haqdarshak: [NITI Aayog Frontier Tech story](https://frontiertech.niti.gov.in/story/a-revolution-for-indias-welfare-how-ai-is-helping-families-access-public-schemes/),
  [Haqdarshak: our offerings](https://haqdarshak.com/our_offerings/), [MIT Solve](https://solve.mit.edu/solutions/84965)
* Jugalbandi: [Microsoft News India](https://news.microsoft.com/en-in/features/with-help-from-next-generation-ai-indian-villagers-gain-easier-access-to-government-services/),
  [Thoughtworks](https://www.thoughtworks.com/en-us/clients/jugalbandi)
* Ayushman Vay Vandana (used for the new 70+ scheme): [PIB release](https://www.pib.gov.in/Pressreleaseshare.aspx?PRID=2099545)
