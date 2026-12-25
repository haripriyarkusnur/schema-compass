// Shows everything in one language, whatever language it was made in.
//
// Scheme names, rules, documents and chat replies are data: they were written (or saved)
// in some language earlier. Instead of asking the server again when the language changes,
// this looks each text up by any of its three forms and returns the chosen one, so a
// switch is instant, works offline, and also changes the conversation so far.
// The texts come from data/translations.yaml through scripts/export_text.py.
// What a person typed and what the AI wrote freely are not in any list and stay as they are.

import data from "./dataText.json";
import type { Family } from "./families";
import { STRINGS } from "./i18n";
import type { Lang } from "./types";

type Tri = Record<Lang, string>;
const LANGS: Lang[] = ["en", "hi", "kn"];
const QUESTIONS = data.questions as Record<string, Tri>;
const DOCUMENTS = data.documents as Record<string, string>;
const TEMPLATES = data.templates as Record<string, Tri>;
const UI = STRINGS as unknown as Record<string, Tri>;
const hasVars = (r: Tri) => r.en.includes("{");

const index = (rows: Tri[]) => {
  const m = new Map<string, Tri>();
  for (const r of rows) for (const l of LANGS) if (r[l] && !m.has(r[l])) m.set(r[l], r);
  return m;
};

const inParens = (s: string) => /\(([^()]+)\)\s*$/.exec(s)?.[1];
const texts = data.texts as Tri[];
// "Atal Pension Yojana (APY)" is also shown as "APY"
const shorts = texts.flatMap((r) => {
  const [en, hi, kn] = LANGS.map((l) => inParens(r[l]));
  return en && hi && kn && /Yojana|Scheme|Nidhi|Maan-dhan|PM-JAY/.test(r.en) && r.en.trim().endsWith(")") && r.en.length < 90 ? [{ en, hi, kn }] : [];
});

const CHOICES: Tri[] = [
  { en: "male", hi: "पुरुष", kn: "ಪುರುಷ" },
  { en: "female", hi: "महिला", kn: "ಮಹಿಳೆ" },
  { en: "transgender", hi: "ट्रांसजेंडर", kn: "ತೃತೀಯ ಲಿಂಗಿ" },
];

const DATA = index([...texts, ...shorts, ...Object.values(QUESTIONS)]);
/** Fixed app texts that end up inside saved data: labels, tapped answers, notes in the chat. */
const SAVED = index([
  ...CHOICES,
  ...Object.entries(UI)
    .filter(([k, r]) => !hasVars(r) && /^(yes|no|me|restored|acOpened|notice|qs[A-Z]|ex(Farmer|Vendor|Elder)|rel_|offline(Reply|Typed|Ask))/.test(k))
    .map(([, r]) => r),
  ...Object.values(TEMPLATES).filter((r) => !hasVars(r)),
]);
const ALL_UI = index(Object.values(UI).filter((r) => !hasVars(r)));

/** One data text (a scheme name, rule, document, question ...) in `lang`, or unchanged. */
export const tr = (text: string, lang: Lang): string => DATA.get(text)?.[lang] ?? text;
/** The same for saved labels and tapped answers ("Me", "Yes", "male", "Example: farmer, 38"). */
export const trLabel = (text: string, lang: Lang): string => (DATA.get(text) ?? SAVED.get(text))?.[lang] ?? text;

export const questionFor = (field: string, lang: Lang): string => QUESTIONS[field]?.[lang] ?? field.replace(/_/g, " ");
export const documentName = (id: string, lang: Lang): string => (DOCUMENTS[id] ? tr(DOCUMENTS[id], lang) : id.replace(/_/g, " "));

/** Every known data text anywhere inside `x`, in `lang`. Ids, numbers and typed text are untouched. */
export function localize<T>(x: T, lang: Lang): T {
  if (typeof x === "string") return tr(x, lang) as T;
  if (Array.isArray(x)) return x.map((v) => localize(v, lang)) as T;
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, localize(v, lang)])) as T;
  return x;
}

// ------------------------------------------------------------------ sentences with values

const phraseRow = (en: string, hi: string, kn: string): Tri => ({ en, hi, kn });
const REQUIRED: Tri[] = [
  phraseRow("anything other than {v}", "{v} के अलावा कुछ भी", "{v} ಹೊರತುಪಡಿಸಿ ಬೇರೆ"),
  phraseRow("equal to {v}", "{v}", "{v}"),
  phraseRow("one of: {v}", "इनमें से एक: {v}", "ಇವುಗಳಲ್ಲಿ ಒಂದು: {v}"),
  phraseRow("none of: {v}", "इनमें से कोई नहीं: {v}", "ಇವುಗಳಲ್ಲಿ ಯಾವುದೂ ಅಲ್ಲ: {v}"),
  phraseRow("less than {v}", "{v} से कम", "{v} ಗಿಂತ ಕಡಿಮೆ"),
  phraseRow("at most {v}", "ज़्यादा से ज़्यादा {v}", "ಗರಿಷ್ಠ {v}"),
  phraseRow("more than {v}", "{v} से ज़्यादा", "{v} ಗಿಂತ ಹೆಚ್ಚು"),
  phraseRow("at least {v}", "कम से कम {v}", "ಕನಿಷ್ಠ {v}"),
];
const SENTENCES: Tri[] = [
  // rule explanations (engine.py)
  phraseRow("Meets: {rule} (checked for every household member).", "शर्त पूरी: {rule} (परिवार के हर सदस्य के लिए जाँचा गया)।", "ಷರತ್ತು ಪೂರೈಸಿದೆ: {rule} (ಕುಟುಂಬದ ಪ್ರತಿ ಸದಸ್ಯರಿಗೂ ಪರಿಶೀಲಿಸಲಾಗಿದೆ)."),
  phraseRow("Meets: {rule} (your {id}: {v}).", "शर्त पूरी: {rule} (आपका जवाब: {v})।", "ಷರತ್ತು ಪೂರೈಸಿದೆ: {rule} (ನಿಮ್ಮ ಉತ್ತರ: {v})."),
  phraseRow("Does not meet: {rule} (your {id}: {v}; required: {req}).", "शर्त पूरी नहीं: {rule} (आपका जवाब: {v}; ज़रूरी: {req})।", "ಷರತ್ತು ಪೂರೈಸಿಲ್ಲ: {rule} (ನಿಮ್ಮ ಉತ್ತರ: {v}; ಬೇಕಾದದ್ದು: {req})."),
  phraseRow("Does not meet: {rule} (not met for: {people}; required for every household member: {req}).", "शर्त पूरी नहीं: {rule} (इनके लिए पूरी नहीं: {people}; परिवार के हर सदस्य के लिए ज़रूरी: {req})।", "ಷರತ್ತು ಪೂರೈಸಿಲ್ಲ: {rule} (ಇವರಿಗೆ ಪೂರೈಸಿಲ್ಲ: {people}; ಕುಟುಂಬದ ಪ್ರತಿ ಸದಸ್ಯರಿಗೂ ಬೇಕಾದದ್ದು: {req})."),
  phraseRow("Unknown: we need your '{id}' to check: {rule}", "पता नहीं: यह जाँचने के लिए आपका जवाब चाहिए: {rule}", "ತಿಳಿದಿಲ್ಲ: ಇದನ್ನು ಪರಿಶೀಲಿಸಲು ನಿಮ್ಮ ಉತ್ತರ ಬೇಕು: {rule}"),
  phraseRow("Unknown: we need '{id}' for {people} to check: {rule}", "पता नहीं: यह जाँचने के लिए {people} का जवाब चाहिए: {rule}", "ತಿಳಿದಿಲ್ಲ: ಇದನ್ನು ಪರಿಶೀಲಿಸಲು {people} ಅವರ ಉತ್ತರ ಬೇಕು: {rule}"),
  phraseRow("Unknown: could not interpret '{id}' = {v} (expected {req}). Please re-check it.", "पता नहीं: जवाब {v} समझ नहीं आया (ज़रूरी: {req})। कृपया फिर से जाँचें।", "ತಿಳಿದಿಲ್ಲ: {v} ಉತ್ತರ ಅರ್ಥವಾಗಲಿಲ್ಲ (ಬೇಕಾದದ್ದು: {req}). ದಯವಿಟ್ಟು ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ."),
  phraseRow("{scheme} and {name} cannot both be availed; choose one.", "{scheme} और {name} दोनों साथ नहीं मिल सकतीं; एक चुनें।", "{scheme} ಮತ್ತು {name} ಎರಡನ್ನೂ ಒಟ್ಟಿಗೆ ಪಡೆಯಲಾಗದು; ಒಂದನ್ನು ಆರಿಸಿ."),
  // document checks (preflight.py)
  phraseRow("Required document not provided: {name}.", "ज़रूरी दस्तावेज़ नहीं दिया गया: {name}।", "ಅಗತ್ಯ ದಾಖಲೆ ನೀಡಿಲ್ಲ: {name}."),
  phraseRow("{finding}: {docA} has {a}, {docB} has {b}.", "{finding}: {docA} में {a}, {docB} में {b}।", "{finding}: {docA} ನಲ್ಲಿ {a}, {docB} ನಲ್ಲಿ {b}."),
];
const FINDINGS: Tri[] = [
  phraseRow("Same name with words in a different order", "नाम वही है, शब्दों का क्रम अलग है", "ಹೆಸರು ಒಂದೇ, ಪದಗಳ ಕ್ರಮ ಬೇರೆ"),
  phraseRow("Names differ slightly (similarity {n})", "नामों में थोड़ा अंतर है (समानता {n})", "ಹೆಸರುಗಳಲ್ಲಿ ಸ್ವಲ್ಪ ವ್ಯತ್ಯಾಸವಿದೆ (ಹೋಲಿಕೆ {n})"),
  phraseRow("Names do not match (similarity {n})", "नाम मेल नहीं खाते (समानता {n})", "ಹೆಸರುಗಳು ಹೊಂದುತ್ತಿಲ್ಲ (ಹೋಲಿಕೆ {n})"),
  phraseRow("Dates of birth differ: one is only a valid date in month/day order (day and month swapped?)", "जन्मतिथि अलग है: एक तारीख़ केवल महीना/दिन क्रम में सही बैठती है (दिन और महीना उलट गए?)", "ಜನ್ಮ ದಿನಾಂಕ ಬೇರೆ ಇದೆ: ಒಂದು ದಿನಾಂಕ ತಿಂಗಳು/ದಿನ ಕ್ರಮದಲ್ಲಿ ಮಾತ್ರ ಸರಿಯಾಗುತ್ತದೆ (ದಿನ ಮತ್ತು ತಿಂಗಳು ಅದಲುಬದಲಾಗಿದೆಯೇ?)"),
  phraseRow("Could not read one of the dates of birth", "एक जन्मतिथि पढ़ी नहीं जा सकी", "ಒಂದು ಜನ್ಮ ದಿನಾಂಕವನ್ನು ಓದಲಾಗಲಿಲ್ಲ"),
  phraseRow("Birth years differ ({a} vs {b})", "जन्म वर्ष अलग हैं ({a} और {b})", "ಜನ್ಮ ವರ್ಷಗಳು ಬೇರೆ ಇವೆ ({a} ಮತ್ತು {b})"),
  phraseRow("Dates of birth differ ({a} vs {b})", "जन्मतिथि अलग हैं ({a} और {b})", "ಜನ್ಮ ದಿನಾಂಕಗಳು ಬೇರೆ ಇವೆ ({a} ಮತ್ತು {b})"),
  phraseRow("Could not read one of the gender values", "एक दस्तावेज़ में लिंग पढ़ा नहीं जा सका", "ಒಂದು ದಾಖಲೆಯಲ್ಲಿ ಲಿಂಗವನ್ನು ಓದಲಾಗಲಿಲ್ಲ"),
  phraseRow("Gender differs ({v} vs {req})", "लिंग अलग है ({v} और {req})", "ಲಿಂಗ ಬೇರೆ ಇದೆ ({v} ಮತ್ತು {req})"),
  phraseRow("Addresses look different (overlap {n})", "पते अलग लगते हैं (मेल {n})", "ವಿಳಾಸಗಳು ಬೇರೆಯಾಗಿ ಕಾಣುತ್ತವೆ (ಹೊಂದಿಕೆ {n})"),
];

interface Compiled {
  row: Tri;
  forms: { re: RegExp; vars: string[] }[];
}
const compile = (row: Tri, from: Lang[] = LANGS): Compiled => ({
  row,
  forms: from.map((l) => {
    const vars: string[] = [];
    const src = row[l]
      .split(/(\{\w+\})/)
      .map((p) => {
        const v = /^\{(\w+)\}$/.exec(p)?.[1];
        if (!v) return p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        vars.push(v);
        return "(.+?)";
      })
      .join("");
    return { re: new RegExp(`^${src}$`), vars };
  }),
});

// the engine and the document check only ever write English
const english = (r: Tri) => compile(r, ["en"]);
const required = REQUIRED.map(english);
const findings = FINDINGS.map(english);
const sentences = SENTENCES.map(english);
const heading = (key: string, tail: string): Tri => Object.fromEntries(LANGS.map((l) => [l, `${TEMPLATES[key][l]}${tail}`])) as Tri;
const replies = [
  heading("needs_info", ": {schemes}"),
  ...Object.values(TEMPLATES).filter((r) => hasVars(r) && r.en !== "{msg}"),
  UI.offlineSummary,
  UI.offlineRejected,
].map((r) => compile(r));

/** One value inside a sentence; null means "this is not that sentence after all". */
function value(kind: string, text: string, lang: Lang): string | null {
  switch (kind) {
    case "scheme":
    case "name":
    case "office":
      return DATA.get(text)?.[lang] ?? null;
    case "schemes": {
      const all = text.split(", ").map((s) => DATA.get(s)?.[lang]);
      return all.every(Boolean) ? all.join(", ") : null;
    }
    case "rule":
      return tr(text, lang);
    case "msg":
      return render(sentences, text, lang) ?? text;
    case "finding":
      return SENTENCE_FINDINGS.get(text)?.[lang] ?? render(findings, text, lang);
    case "docA":
    case "docB": {
      const [, id, n] = /^(\w+)#(\d+)$/.exec(text) ?? [];
      return id ? `${documentName(id, lang)} (${Number(n) + 1})` : text;
    }
    case "field":
      // the server names the stored field; people know the question
      return QUESTIONS[text]?.[lang] ?? DATA.get(text)?.[lang] ?? text;
    case "v":
    case "req":
      if (/^'.+'$/.test(text)) return `'${value(kind, text.slice(1, -1), lang)}'`;
      return render(required, text, lang) ?? text.split(", ").map((s) => trLabel(s === "yes" ? UI.yes.en : s === "no" ? UI.no.en : s, lang)).join(", ");
    default:
      return text;
  }
}
const SENTENCE_FINDINGS = index(FINDINGS.filter((r) => !hasVars(r)));

/** Recognise `text` as one of the templates, in any language, and write it in `lang`. */
function render(list: Compiled[], text: string, lang: Lang): string | null {
  for (const { row, forms } of list)
    for (const { re, vars } of forms) {
      const m = re.exec(text);
      if (!m) continue;
      const values = vars.map((v, i) => value(v, m[i + 1], lang));
      if (values.some((v) => v === null)) continue;
      return row[lang].replace(/\{(\w+)\}/g, (_, k: string) => values[vars.indexOf(k)] ?? "");
    }
  return null;
}

/** A sentence from the rule engine or the document check (these are made in English). */
export const sentence = (text: string, lang: Lang): string => (lang === "en" ? text : render(sentences, text, lang) ?? tr(text, lang));

const STATUS: Record<string, Tri> = { eligible: UI.eligible, needs_info: UI.needs_info, ineligible: UI.ineligible };
const SEVERITY: Record<string, Tri> = { error: UI.error, warning: UI.warning };

function replyLine(line: string, lang: Lang): string {
  const [, mark, body] = /^(\s*(?:-\s+|\d+\.\s+)?)(.*)$/s.exec(line)!;
  if (!body.trim()) return line;
  const whole = (s: string): string | null => (DATA.get(s) ?? SAVED.get(s))?.[lang] ?? render(replies, s, lang) ?? (lang === "en" ? null : render(sentences, s, lang));
  const known = (s: string): string | null => {
    const direct = whole(s);
    if (direct !== null) return direct;
    if (s.endsWith(":")) {
      const head = whole(s.slice(0, -1));
      if (head !== null) return `${head}:`;
    }
    // "Apply for X (rules not yet verified ...)"
    for (const l of LANGS) {
      const tail = ` ${TEMPLATES.unverified[l]}`;
      const head = s.endsWith(tail) ? whole(s.slice(0, -tail.length)) : null;
      if (head !== null) return `${head} ${TEMPLATES.unverified[lang]}`;
    }
    // "PM-KISAN: eligible", "Meets: ... [source: https://...]", "[error] Names do not match ..."
    let m = /^(.+): (eligible|needs_info|ineligible)$/.exec(s);
    if (m) return `${tr(m[1], lang)}: ${STATUS[m[2]][lang]}`;
    m = /^(.+) \[source: (\S+)\]$/.exec(s);
    if (m) return `${sentence(m[1], lang)} [${UI.source[lang]}: ${m[2]}]`;
    m = /^\[(error|warning)\] (.+)$/.exec(s);
    if (m) return `${SEVERITY[m[1]][lang]}: ${sentence(m[2], lang)}`;
    return null;
  };
  return mark + (known(body) ?? body);
}

/** An assistant message, whatever language it was written in, in `lang`. */
export const localizeReply = (text: string, lang: Lang): string =>
  text
    .split("\n")
    .map((l) => replyLine(l, lang))
    .join("\n");

/** An error to show: our own texts in `lang`; a server's English detail only to English readers. */
export function errorText(message: string, lang: Lang): string {
  const own = ALL_UI.get(message);
  if (own) return own[lang];
  const code = /^(\d{3}):/.exec(message)?.[1];
  if (code === "429") return UI.errBusy[lang];
  if (/failed to fetch|network|load failed/i.test(message) || /^50[234]$/.test(code ?? "")) return UI.needsConnection[lang];
  return lang === "en" ? message : UI.errGeneric[lang];
}

/** A family as it should be shown now. For display only: what is saved is never rewritten. */
export function localizeFamily(f: Family, lang: Lang): Family {
  const { messages, label, ...rest } = f;
  const x = localize(rest, lang);
  const people = <M extends { name: string }>(ms: M[]) => ms.map((m) => ({ ...m, name: trLabel(m.name, lang) }));
  return {
    ...x,
    label: trLabel(label, lang),
    messages: messages.map((m) => ({ ...m, content: m.role === "assistant" ? localizeReply(m.content, lang) : trLabel(m.content, lang) })),
    household: x.household && { ...x.household, members: people(x.household.members) },
    householdResult: x.householdResult && { ...x.householdResult, members: people(x.householdResult.members) },
  };
}
