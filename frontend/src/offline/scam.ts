// A port of src/schemegraph/scam.py: deterministic warning signs in a message, call
// script or link. It runs in the browser, so it works with no connection and the
// message never leaves the phone. offline.test.ts checks it against the Python output.
// Finding nothing is "none_found": never "safe".

import type { BChannel, BScams, LocalText } from "./types";

export type Severity = "high" | "medium" | "low";
export type Risk = Severity | "none_found";
export type LinkKind = "official" | "short" | "lookalike" | "unofficial";

export interface ScamFlagHit {
  id: string;
  severity: Severity;
  title: string;
  why: string;
  evidence: string[];
}

export interface LinkCheck {
  url: string;
  host: string;
  official: boolean;
  kind: LinkKind;
}

export interface ReportOut {
  id: string;
  name: string;
  how: string;
  url: string | null;
  phone: string | null;
  verified: boolean;
}

export interface ScamCheck {
  risk: Risk;
  flags: ScamFlagHit[];
  links: LinkCheck[];
  advice: string[];
  report: ReportOut[];
}

const MAX_GAP = 2;
const NEG_BEFORE = 3;
const NEG_AFTER = 2;

// Python's \b on str is Unicode-aware; JS's is ASCII-only, so spell it out.
const W = String.raw`[\p{L}\p{N}_]`;
const B = (s: string) => new RegExp(String.raw`(?<!${W})(?:${s})(?!${W})`, "gu");
const CANON: [RegExp, string][] = [
  [/₹/gu, " rs "],
  [B("rupees|rupee|rupaye|rupay"), " rs "],
  [/रुपये|रुपए|रुपया|ರೂಪಾಯಿ/gu, " rs "],
  [B(String.raw`do\s+not|don['’]?t|didn['’]?t|never\s+ever`), " not "],
];

const TLDS =
  "com|in|net|org|info|xyz|top|online|site|link|ly|me|co|app|io|live|club|shop|biz|cc|" +
  "at|gd|gl|id|tk|ml|ga|cf|gq|buzz|icu|vip|cn|ru|website|click";
const URL_RE = new RegExp(String.raw`(?:https?://)?(?:[a-z0-9-]+\.)+(?:${TLDS})(?![a-z0-9-])(?:/[^\s]*)?`, "gu");

const RANK: Record<Severity, number> = { high: 3, medium: 2, low: 1 };
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;

export function tokens(text: string): string[] {
  let s = text.toLowerCase();
  for (const [re, rep] of CANON) s = s.replace(re, rep);
  const out: string[] = [];
  let cur = "";
  for (const ch of s) {
    if (WORD_CHAR.test(ch)) cur += ch;
    else if (cur) {
      out.push(cur);
      cur = "";
    }
  }
  if (cur) out.push(cur);
  return out;
}

export function findPhrase(phrase: string[], words: string[], negations: Set<string>): [number, number] | null {
  if (!phrase.length) return null;
  const endFrom = (k: number, pos: number): number | null => {
    if (k === phrase.length) return pos;
    for (let j = pos + 1; j < Math.min(words.length, pos + 2 + MAX_GAP); j++) {
      if (words[j] === phrase[k]) {
        const e = endFrom(k + 1, j);
        if (e !== null) return e;
      }
    }
    return null;
  };
  for (let i = 0; i < words.length; i++) {
    if (words[i] !== phrase[0]) continue;
    const e = endFrom(1, i);
    if (e === null) continue;
    const around = [...words.slice(Math.max(0, i - NEG_BEFORE), i), ...words.slice(e + 1, e + 1 + NEG_AFTER)];
    if (around.some((w) => negations.has(w))) continue;
    return [i, e];
  }
  return null;
}

export function classifyHost(host: string, cfg: BScams): LinkKind {
  if (cfg.official_suffixes.some((s) => host === s || host.endsWith("." + s))) return "official";
  if (cfg.short_link_hosts.includes(host)) return "short";
  if (cfg.lookalike_words.some((w) => host.includes(w))) return "lookalike";
  return "unofficial";
}

export function findLinks(text: string, cfg: BScams): LinkCheck[] {
  const seen = new Map<string, LinkCheck>();
  for (const m of text.toLowerCase().matchAll(URL_RE)) {
    const url = m[0].replace(/[.,);:!?'"]+$/, "");
    let host = url.replace(/^https?:\/\//, "").split("/")[0];
    if (host.startsWith("www.")) host = host.slice(4);
    if (seen.has(url)) continue;
    const kind = classifyHost(host, cfg);
    seen.set(url, { url, host, official: kind === "official", kind });
  }
  return [...seen.values()];
}

const loc = (t: LocalText, lang: string) => t[lang] || t.en;

export function checkMessage(cfg: BScams, channels: BChannel[], message: string, lang = "en"): ScamCheck {
  const words = tokens(message);
  const negations = new Set(cfg.negations.flatMap(tokens));
  const hits: ScamFlagHit[] = [];
  for (const flag of cfg.flags) {
    const evidence: string[] = [];
    for (const phrases of Object.values(flag.phrases)) {
      for (const p of phrases) {
        if (!evidence.includes(p) && findPhrase(tokens(p), words, negations)) evidence.push(p);
      }
    }
    if (evidence.length) {
      hits.push({ id: flag.id, severity: flag.severity, title: loc(flag.title, lang), why: loc(flag.why, lang), evidence });
    }
  }
  const links = findLinks(message, cfg);
  for (const kind of ["short", "lookalike", "unofficial"] as const) {
    const found = links.filter((l) => l.kind === kind).map((l) => l.url);
    const f = cfg.link_flags.find((x) => x.id === kind);
    if (found.length && f) {
      hits.push({ id: `${kind}_link`, severity: f.severity, title: loc(f.title, lang), why: loc(f.why, lang), evidence: found });
    }
  }
  hits.sort((a, b) => RANK[b.severity] - RANK[a.severity] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return {
    risk: hits.length ? hits[0].severity : "none_found",
    flags: hits,
    links,
    advice: cfg.advice.map((a) => loc(a, lang)),
    report: channels
      .filter((c) => c.use_for.includes("scam"))
      .map((c) => ({ id: c.id, name: loc(c.name, lang), how: loc(c.how, lang), url: c.url, phone: c.phone, verified: c.verified })),
  };
}
