// "Explore" computations: life map, what-if and document leverage.
//
// Everything here re-runs the same rule engine the app already uses offline
// (offline/engine.ts, kept identical to the Python engine by the parity tests) on
// changed copies of the person's profile. Nothing is predicted or scored by a model:
// a band on the life map or a "+2 schemes" in what-if is the engine's own answer for
// that changed profile, with every other answer kept as it is.

import { evaluateAll, neededDocuments, orderDocuments, type OfflineKB } from "./offline/engine";
import type { Decision, Status } from "./types";

export type Profile = Record<string, unknown>;

const RANK: Record<Status, number> = { ineligible: 0, needs_info: 1, eligible: 2 };

// ------------------------------------------------------------------ life map

export const MAX_AGE = 90;

export interface LifeRow {
  scheme_id: string;
  scheme_name: string;
  /** status at age 0..MAX_AGE (index = age) */
  byAge: Status[];
  /** status at the person's current age, if known */
  now: Status | null;
  /** first age with eligible / needs_info, or null if never */
  opensAt: number | null;
}

/** Does any rule of any scheme look at age? Only then does the map say anything. */
export function ageMatters(kb: OfflineKB): boolean {
  return [...kb.schemes.values()].some((s) => s.rules.some((r) => r.field === "age"));
}

/** Each scheme's status at every age 0..MAX_AGE, with every other answer unchanged. */
export function lifeMap(kb: OfflineKB, profile: Profile, held: string[] = []): LifeRow[] {
  const ages = Array.from({ length: MAX_AGE + 1 }, (_, a) => a);
  const per = ages.map((age) => evaluateAll(kb, { ...profile, age }, held));
  const current = typeof profile.age === "number" ? Math.min(MAX_AGE, Math.max(0, Math.round(profile.age))) : null;
  const rows: LifeRow[] = [...kb.schemes.values()].map((s, i) => {
    const byAge = per.map((ds) => ds[i].status);
    const first = byAge.findIndex((st) => st !== "ineligible");
    return {
      scheme_id: s.id,
      scheme_name: s.name,
      byAge,
      now: current === null ? null : byAge[current],
      opensAt: first < 0 ? null : first,
    };
  });
  // Open now first, then soonest to open after today, then closed / never; ties by name.
  const from = current ?? 0;
  const key = (r: LifeRow) => {
    if (r.now !== null && r.now !== "ineligible") return -1 - RANK[r.now];
    const next = r.byAge.findIndex((st, a) => a >= from && st !== "ineligible");
    return next < 0 ? 1000 : next;
  };
  return rows.sort((a, b) => key(a) - key(b) || a.scheme_name.localeCompare(b.scheme_name));
}

/** Contiguous runs of the same status, for drawing bands. */
export function runs(byAge: Status[]): { from: number; to: number; status: Status }[] {
  const out: { from: number; to: number; status: Status }[] = [];
  byAge.forEach((st, age) => {
    const last = out[out.length - 1];
    if (last && last.status === st && last.to === age - 1) last.to = age;
    else out.push({ from: age, to: age, status: st });
  });
  return out;
}

export interface LifeEvent {
  scheme_id: string;
  scheme_name: string;
  kind: "closes" | "opens";
  age: number;
  inYears: number;
}

/** Windows that close and open after the current age (age-only changes). */
export function lifeEvents(rows: LifeRow[], age: number): LifeEvent[] {
  const out: LifeEvent[] = [];
  for (const r of rows) {
    const now = r.byAge[age];
    for (let a = age + 1; a <= MAX_AGE; a++) {
      const prev = r.byAge[a - 1];
      const cur = r.byAge[a];
      if (prev !== "ineligible" && cur === "ineligible" && now !== "ineligible") {
        out.push({ scheme_id: r.scheme_id, scheme_name: r.scheme_name, kind: "closes", age: a, inYears: a - age });
        break;
      }
      if (prev === "ineligible" && cur !== "ineligible" && now === "ineligible") {
        out.push({ scheme_id: r.scheme_id, scheme_name: r.scheme_name, kind: "opens", age: a, inYears: a - age });
        break;
      }
    }
  }
  return out.sort((a, b) => a.inYears - b.inYears);
}

// ------------------------------------------------------------------ what if

export interface Change {
  scheme_id: string;
  scheme_name: string;
  from: Status;
  to: Status;
}

export function diff(before: Decision[], after: Decision[]): { better: Change[]; worse: Change[] } {
  const prev = new Map(before.map((d) => [d.scheme_id, d.status]));
  const better: Change[] = [];
  const worse: Change[] = [];
  for (const d of after) {
    const from = prev.get(d.scheme_id);
    if (!from || from === d.status) continue;
    const c = { scheme_id: d.scheme_id, scheme_name: d.scheme_name, from, to: d.status };
    (RANK[d.status] > RANK[from] ? better : worse).push(c);
  }
  return { better, worse };
}

export interface Lever {
  field: string;
  value: boolean;
  /** a rule on this field is marked fixable: something the person can realistically change */
  fixable: boolean;
  better: Change[];
  worse: Change[];
}

/**
 * Yes/no answers whose change would move at least one scheme. For an unanswered field
 * both answers are tried; for an answered one, the opposite answer. Sorted so the answer
 * that improves the most schemes comes first, and changes a person can make before others.
 */
export function levers(kb: OfflineKB, profile: Profile, held: string[] = []): Lever[] {
  const base = evaluateAll(kb, profile, held);
  const fixable = new Set<string>();
  const used = new Set<string>();
  for (const s of kb.schemes.values())
    for (const r of s.rules) {
      used.add(r.field);
      if (r.fixable) fixable.add(r.field);
    }
  const out: Lever[] = [];
  for (const f of kb.fields.values()) {
    if (f.type !== "bool" || !used.has(f.id)) continue;
    const cur = profile[f.id];
    const options = typeof cur === "boolean" ? [!cur] : [true, false];
    for (const value of options) {
      const d = diff(base, evaluateAll(kb, { ...profile, [f.id]: value }, held));
      // Only answers that would open something: "if you were an MP, PM-KISAN closes" helps nobody.
      if (d.better.length) out.push({ field: f.id, value, fixable: fixable.has(f.id), ...d });
    }
  }
  const score = (l: Lever) => l.better.length * 10 - l.worse.length + (l.fixable ? 5 : 0);
  return out.sort((a, b) => score(b) - score(a) || a.field.localeCompare(b.field));
}

// ------------------------------------------------------------------ document leverage

export interface DocLever {
  doc: string;
  /** schemes still open to the person (eligible or needs info) that need this document */
  schemes: { id: string; name: string; status: Status }[];
}

/** For each document the person does not hold: which still-open schemes need it. */
export function documentLeverage(kb: OfflineKB, decisions: Decision[], held: string[]): DocLever[] {
  const heldSet = new Set(held);
  const open = decisions.filter((d) => d.status !== "ineligible");
  const out = new Map<string, DocLever>();
  for (const d of open) {
    const scheme = kb.schemes.get(d.scheme_id);
    if (!scheme) continue;
    for (const doc of neededDocuments(kb, scheme.required_documents, held)) {
      if (heldSet.has(doc)) continue;
      const e = out.get(doc) ?? { doc, schemes: [] };
      e.schemes.push({ id: d.scheme_id, name: d.scheme_name, status: d.status });
      out.set(doc, e);
    }
  }
  return [...out.values()].sort((a, b) => b.schemes.length - a.schemes.length || a.doc.localeCompare(b.doc));
}

// ------------------------------------------------------------------ graph layout

export interface GNode {
  id: string;
  kind: "scheme" | "document";
  label: string;
  x: number;
  y: number;
}
export interface GEdge {
  from: string;
  to: string;
  kind: "requires" | "doc_requires" | "prerequisite" | "conflict";
}

/** Two columns: documents (dependencies first) on the left, schemes on the right. */
export function graphLayout(
  kb: OfflineKB,
  order: string[],
  opts: { width: number; rowH: number; top: number },
): { nodes: GNode[]; edges: GEdge[]; height: number } {
  const docNames = new Map(kb.bundle.documents.map((d) => [d.id, d.name]));
  const docs = orderDocuments(kb, new Set(kb.bundle.documents.map((d) => d.id)));
  const schemes = order.filter((id) => kb.schemes.has(id));
  const rows = Math.max(docs.length, schemes.length);
  const height = opts.top * 2 + (rows - 1) * opts.rowH;
  const span = (n: number, i: number) =>
    opts.top + (n <= 1 ? 0 : (i * (rows - 1) * opts.rowH) / (n - 1)) + (n === 1 ? ((rows - 1) * opts.rowH) / 2 : 0);
  const nodes: GNode[] = [
    ...docs.map((id, i) => ({ id, kind: "document" as const, label: docNames.get(id) ?? id, x: opts.width * 0.3, y: span(docs.length, i) })),
    ...schemes.map((id, i) => ({
      id,
      kind: "scheme" as const,
      label: kb.schemes.get(id)!.name,
      x: opts.width * 0.62,
      y: span(schemes.length, i),
    })),
  ];
  const edges: GEdge[] = [];
  for (const id of schemes) {
    const s = kb.schemes.get(id)!;
    for (const d of s.required_documents) edges.push({ from: id, to: d, kind: "requires" });
    for (const p of s.prerequisite_schemes) edges.push({ from: id, to: p, kind: "prerequisite" });
    for (const c of s.conflicts_with) if (id < c && kb.schemes.has(c)) edges.push({ from: id, to: c, kind: "conflict" });
  }
  for (const d of docs) for (const r of kb.requires(d)) edges.push({ from: d, to: r, kind: "doc_requires" });
  return { nodes, edges, height };
}
