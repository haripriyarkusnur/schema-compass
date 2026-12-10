// A line-for-line port of src/schemegraph/engine.py (evaluate, deadlines, near misses)
// and agents/fields.py (coerce), so the app can decide eligibility with no connection.
// It must give exactly the answers the Python engine gives: offline.test.ts checks it
// against fixtures.json, which scripts/export_offline.py writes from the Python code.
// Eligibility is still decided only by rules; missing values stay unknown.

import type { Deadline, Decision, NearMiss, RuleResult, Status } from "../types";
import type { BField, BRule, BScheme, Bundle } from "./types";

type Profile = Record<string, unknown>;

// ------------------------------------------------------------------ python-isms

/** Python's str() for the values a profile holds (bool handled by fmt). */
function pyStr(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  return pyRepr(v);
}

/** Python's repr(), enough for profile values. */
export function pyRepr(v: unknown): string {
  if (v === null || v === undefined) return "None";
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") {
    const q = v.includes("'") && !v.includes('"') ? '"' : "'";
    let s = v.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t");
    if (q === "'") s = s.replace(/'/g, "\\'");
    return q + s + q;
  }
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  if (typeof v === "object") {
    return (
      "{" +
      Object.entries(v as Record<string, unknown>)
        .map(([k, x]) => `${pyRepr(k)}: ${pyRepr(x)}`)
        .join(", ") +
      "}"
    );
  }
  return String(v);
}

const DIGIT_ZEROS = [0x30, 0x966, 0xce6]; // ASCII, Devanagari, Kannada

function asciiDigits(s: string): string {
  return s.replace(/[०-९೦-೯]/g, (c) => {
    const cp = c.codePointAt(0)!;
    const zero = DIGIT_ZEROS.find((z) => cp >= z && cp <= z + 9)!;
    return String(cp - zero);
  });
}

/** Python float(str): digits (any script we support), optional underscores, inf/nan. */
function pyFloat(raw: string): number | null {
  const s = asciiDigits(raw.trim());
  if (/^[+-]?(inf|infinity)$/i.test(s)) return s.startsWith("-") ? -Infinity : Infinity;
  if (/^[+-]?nan$/i.test(s)) return NaN;
  const d = String.raw`\d(?:_?\d)*`;
  const re = new RegExp(String.raw`^[+-]?(?:${d}(?:\.(?:${d})?)?|\.${d})(?:[eE][+-]?${d})?$`);
  if (!re.test(s)) return null;
  return Number(s.replace(/_/g, ""));
}

function asNumber(v: unknown): number | null {
  if (typeof v === "boolean") return null;
  if (typeof v === "number") return v;
  if (typeof v === "string") return pyFloat(v);
  return null;
}

function norm(v: unknown): unknown {
  return typeof v === "string" ? v.trim().toLowerCase() : v;
}

/** Python ==, where True == 1 and 1 == 1.0. */
function pyEq(a: unknown, b: unknown): boolean {
  const scalar = (x: unknown) => typeof x === "number" || typeof x === "boolean";
  if (scalar(a) && scalar(b)) return Number(a) === Number(b);
  if (typeof a === "string" || typeof b === "string") return a === b;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
  return a === b;
}

// ------------------------------------------------------------------ rules

function fmt(v: unknown): string {
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (Array.isArray(v)) return v.map(fmt).join(", ");
  return pyStr(v);
}

const OP_TEXT: Record<BRule["op"], string> = {
  eq: "equal to {v}",
  ne: "anything other than {v}",
  in: "one of: {v}",
  not_in: "none of: {v}",
  lt: "less than {v}",
  lte: "at most {v}",
  gt: "more than {v}",
  gte: "at least {v}",
  is_true: "yes",
  is_false: "no",
};

export function describeRequirement(rule: BRule): string {
  return OP_TEXT[rule.op].replace("{v}", fmt(rule.value));
}

function compare(rule: BRule, actual: unknown): boolean | null {
  const op = rule.op;
  if (op === "is_true" || op === "is_false") {
    if (typeof actual !== "boolean") return null;
    return op === "is_true" ? actual : !actual;
  }
  if (op === "lt" || op === "lte" || op === "gt" || op === "gte") {
    const a = asNumber(actual);
    const b = Number(rule.value);
    if (a === null) return null;
    return { lt: a < b, lte: a <= b, gt: a > b, gte: a >= b }[op];
  }
  if (op === "in" || op === "not_in") {
    const n = norm(actual);
    const member = ((rule.value as unknown[]) ?? []).some((x) => pyEq(n, norm(x)));
    return op === "in" ? member : !member;
  }
  const expected = rule.value;
  let same: boolean;
  if (typeof expected === "number") {
    const a = asNumber(actual);
    if (a === null) return null;
    same = a === expected;
  } else {
    if (typeof expected === "boolean" && typeof actual !== "boolean") return null;
    same = pyEq(norm(actual), norm(expected));
  }
  return op === "eq" ? same : !same;
}

export function evalRule(rule: BRule, profile: Profile): RuleResult & { members_failed: string[]; members_unknown: string[] } {
  const actual = profile[rule.field] ?? null;
  const base = {
    rule_id: rule.id,
    field: rule.field,
    op: rule.op,
    expected: rule.value ?? null,
    actual,
    fixable: rule.fixable,
    source: rule.source,
    members_failed: [] as string[],
    members_unknown: [] as string[],
  };
  if (actual === null || (typeof actual === "string" && !actual.trim())) {
    return {
      ...base,
      outcome: "unknown",
      explanation: `Unknown: we need your '${rule.field}' to check: ${rule.description}`,
    };
  }
  const verdict = compare(rule, actual);
  if (verdict === null) {
    return {
      ...base,
      outcome: "unknown",
      explanation:
        `Unknown: could not interpret '${rule.field}' = ${pyRepr(actual)} ` +
        `(expected ${describeRequirement(rule)}). Please re-check it.`,
    };
  }
  if (verdict) {
    return {
      ...base,
      outcome: "pass",
      explanation: `Meets: ${rule.description} (your ${rule.field}: ${fmt(actual)}).`,
    };
  }
  return {
    ...base,
    outcome: "fail",
    explanation:
      `Does not meet: ${rule.description} (your ${rule.field}: ${fmt(actual)}; ` +
      `required: ${describeRequirement(rule)}).`,
  };
}

// ------------------------------------------------------------------ the knowledge base

export class OfflineKB {
  readonly schemes: Map<string, BScheme>;
  readonly fields: Map<string, BField>;
  readonly docs: Map<string, string[]>;

  constructor(readonly bundle: Bundle) {
    this.schemes = new Map([...bundle.schemes].sort((a, b) => cmp(a.id, b.id)).map((s) => [s.id, s]));
    this.fields = new Map(bundle.fields.map((f) => [f.id, f]));
    this.docs = new Map(bundle.documents.map((d) => [d.id, d.requires_documents]));
  }

  requires(doc: string): string[] {
    const r = this.docs.get(doc);
    if (!r) throw new Error(`unknown document '${doc}'`);
    return r;
  }
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function neededDocuments(kb: OfflineKB, roots: string[], held: string[] = []): Set<string> {
  const heldSet = new Set(held);
  const out = new Set<string>();
  const queue = roots.filter((r) => !heldSet.has(r));
  while (queue.length) {
    const d = queue.shift()!;
    if (out.has(d)) continue;
    out.add(d);
    for (const dep of kb.requires(d)) if (!heldSet.has(dep) && !out.has(dep)) queue.push(dep);
  }
  return out;
}

/** networkx.lexicographical_topological_sort: dependencies first, ties by id. */
export function orderDocuments(kb: OfflineKB, ids: Set<string>): string[] {
  const indeg = new Map<string, number>([...ids].map((d) => [d, 0]));
  const next = new Map<string, string[]>([...ids].map((d) => [d, []]));
  for (const d of ids) {
    for (const dep of new Set(kb.requires(d))) {
      if (ids.has(dep)) {
        next.get(dep)!.push(d);
        indeg.set(d, indeg.get(d)! + 1);
      }
    }
  }
  const ready = [...ids].filter((d) => indeg.get(d) === 0);
  const out: string[] = [];
  while (ready.length) {
    ready.sort(cmp);
    const d = ready.shift()!;
    out.push(d);
    for (const n of next.get(d)!) {
      indeg.set(n, indeg.get(n)! - 1);
      if (indeg.get(n) === 0) ready.push(n);
    }
  }
  return out;
}

// ------------------------------------------------------------------ decisions

export function evaluate(kb: OfflineKB, scheme: BScheme, profile: Profile, held: string[] = []): Decision {
  const trace = scheme.rules.map((r) => evalRule(r, profile));
  const failed = trace.filter((t) => t.outcome === "fail");
  const unknown = trace.filter((t) => t.outcome === "unknown");
  const status: Status = failed.length ? "ineligible" : unknown.length ? "needs_info" : "eligible";
  return {
    scheme_id: scheme.id,
    scheme_name: scheme.name,
    status,
    verified: scheme.verified,
    benefit: scheme.benefit,
    failed_rules: failed,
    missing_fields: [...new Set(unknown.map((t) => t.field))],
    missing_documents: orderDocuments(kb, neededDocuments(kb, scheme.required_documents, held)),
    trace,
    source: scheme.source,
  };
}

export function evaluateAll(kb: OfflineKB, profile: Profile, held: string[] = []): Decision[] {
  return [...kb.schemes.values()].map((s) => evaluate(kb, s, profile, held));
}

export function groupByStatus(ds: Decision[]): Record<Status, Decision[]> {
  const g: Record<Status, Decision[]> = { eligible: [], needs_info: [], ineligible: [] };
  for (const d of ds) g[d.status].push(d);
  return g;
}

export function missingFields(ds: Decision[]): string[] {
  const seen = new Set<string>();
  for (const d of ds) if (d.status === "needs_info") d.missing_fields.forEach((f) => seen.add(f));
  return [...seen];
}

/** agents.intake.rank_missing_fields: unblock the most needs_info schemes first. */
export function rankMissingFields(needsInfo: Decision[]): string[] {
  const counts = new Map<string, number>();
  for (const d of needsInfo) for (const f of d.missing_fields) counts.set(f, (counts.get(f) ?? 0) + 1);
  const order = [...counts.keys()];
  return order.sort((a, b) => counts.get(b)! - counts.get(a)! || order.indexOf(a) - order.indexOf(b));
}

export function nearMisses(kb: OfflineKB, profile: Profile): NearMiss[] {
  return evaluateAll(kb, profile)
    .filter((d) => d.failed_rules.length === 1)
    .map((d) => ({
      scheme_id: d.scheme_id,
      scheme_name: d.scheme_name,
      failed_rule: d.failed_rules[0],
      fixable: d.failed_rules[0].fixable,
      unknown_fields: d.missing_fields,
    }));
}

const URGENT_YEARS = 1;
const SOON_YEARS = 3;

function closesAt(rule: BRule): number {
  const v = Number(rule.value);
  return rule.op === "lte" ? Math.floor(v) + 1 : Math.ceil(v);
}

export function deadlines(kb: OfflineKB, profile: Profile, decisions?: Decision[]): Deadline[] {
  const yearly = new Set(kb.bundle.fields.filter((f) => f.increases_yearly).map((f) => f.id));
  if (!yearly.size) return [];
  const ds = decisions ?? evaluateAll(kb, profile);
  const out: Deadline[] = [];
  for (const d of ds) {
    if (d.status === "ineligible") continue;
    const scheme = kb.schemes.get(d.scheme_id)!;
    for (const r of scheme.rules) {
      if (!yearly.has(r.field) || (r.op !== "lt" && r.op !== "lte")) continue;
      const res = d.trace.find((t) => t.rule_id === r.id)!;
      const current = asNumber(profile[r.field]);
      if (res.outcome !== "pass" || current === null) continue;
      const closes = closesAt(r);
      const left = closes - current;
      if (left <= 0) continue;
      out.push({
        scheme_id: d.scheme_id,
        scheme_name: d.scheme_name,
        rule_id: r.id,
        field: r.field,
        current,
        closes_at: closes,
        years_left: left,
        urgency: left <= URGENT_YEARS ? "urgent" : left <= SOON_YEARS ? "soon" : "later",
        description: r.description,
        verified: scheme.verified,
        source: r.source,
      });
    }
  }
  return out.sort((a, b) => a.years_left - b.years_left || cmp(a.scheme_id, b.scheme_id) || cmp(a.rule_id, b.rule_id));
}

// ------------------------------------------------------------------ answers (agents/fields.py)

const YES = new Set(["yes", "y", "true", "haan", "han", "ha", "हाँ", "हां", "हा", "ಹೌದು", "houdu", "hudu"]);
const NO = new Set(["no", "n", "false", "nahi", "nahin", "नहीं", "नही", "ना", "ಇಲ್ಲ", "illa"]);

export class CoercionError extends Error {}

export function coerce(spec: BField, value: unknown): unknown {
  const t = spec.type;
  if (value === null || value === undefined) throw new CoercionError("empty");
  if (t === "bool") {
    if (typeof value === "boolean") return value;
    const s = String(value).trim().toLowerCase().replace(/[.!]+$/, "");
    if (YES.has(s)) return true;
    if (NO.has(s)) return false;
    throw new CoercionError("expected yes/no");
  }
  if (t === "int" || t === "float") {
    if (typeof value === "boolean") throw new CoercionError("expected a number");
    let num: number;
    if (typeof value === "number") num = value;
    else {
      const s = asciiDigits(String(value)).replace(/,/g, "");
      const nums = s.match(/-?\d+(?:\.\d+)?/g) ?? [];
      if (nums.length !== 1) throw new CoercionError("expected one number");
      num = Number(nums[0]);
    }
    if (num < 0) throw new CoercionError("expected a non-negative number");
    if (t === "int" && !Number.isInteger(num)) throw new CoercionError("expected a whole number");
    return num;
  }
  if (t === "enum") {
    const s = String(value).trim().toLowerCase();
    const hit = (spec.choices ?? []).find((c) => c.toLowerCase() === s);
    if (hit === undefined) throw new CoercionError("expected one of the choices");
    return hit;
  }
  const s = String(value).trim();
  if (!s) throw new CoercionError("empty");
  return s;
}

/** Returns [new profile, rejected field ids]. Unknown fields are rejected. */
export function applyUpdates(kb: OfflineKB, profile: Profile, updates: Profile): [Profile, string[]] {
  const out = { ...profile };
  const rejected: string[] = [];
  for (const [field, raw] of Object.entries(updates)) {
    const spec = kb.fields.get(field);
    try {
      if (!spec) throw new CoercionError("unknown field");
      out[field] = coerce(spec, raw);
    } catch {
      rejected.push(field);
    }
  }
  return [out, rejected];
}
