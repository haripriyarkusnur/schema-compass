// Application tracker and document wallet: pure date logic, kept separate so it is testable.
//
// The reminder cadence (check every 30 days, escalate after 90) is a UX choice, NOT a
// scheme rule or an official processing time; the UI words it as a reminder to check.

export type AppStatus = "applied" | "approved" | "paid" | "rejected";

export interface Application {
  scheme_id: string;
  scheme_name: string;
  status: AppStatus;
  appliedOn: string; // YYYY-MM-DD
  reference?: string;
  lastChecked?: string; // YYYY-MM-DD
}

export interface HeldDoc {
  name?: string;
  expiresOn?: string; // YYYY-MM-DD; absent = does not expire / unknown
}

export const CHECK_EVERY_DAYS = 30;
export const ESCALATE_AFTER_DAYS = 90;
export const EXPIRY_WARN_DAYS = 30;

export function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Whole days from a to b (dates as YYYY-MM-DD, compared in UTC so DST never shifts a day). */
export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export interface FollowUp {
  due: boolean; // time to check the status again
  escalate: boolean; // waiting a long time: suggest asking at the office / Fix a problem
  daysSinceApplied: number;
  daysSinceCheck: number;
}

export function followUp(app: Application, on: string = today()): FollowUp | null {
  if (app.status === "paid" || app.status === "rejected") return null;
  const daysSinceApplied = daysBetween(app.appliedOn, on);
  const daysSinceCheck = daysBetween(app.lastChecked ?? app.appliedOn, on);
  return {
    due: daysSinceCheck >= CHECK_EVERY_DAYS,
    escalate: app.status === "applied" && daysSinceApplied >= ESCALATE_AFTER_DAYS,
    daysSinceApplied,
    daysSinceCheck,
  };
}

export type DocState = "valid" | "expiring" | "expired";

export function docState(doc: HeldDoc, on: string = today()): { state: DocState; daysLeft: number | null } {
  if (!doc.expiresOn) return { state: "valid", daysLeft: null };
  const left = daysBetween(on, doc.expiresOn);
  if (left < 0) return { state: "expired", daysLeft: left };
  return { state: left <= EXPIRY_WARN_DAYS ? "expiring" : "valid", daysLeft: left };
}

/** Documents the family holds and can still use (expired ones must be obtained again). */
export function usableDocuments(docs: Record<string, HeldDoc> | undefined, on: string = today()): string[] {
  return Object.entries(docs ?? {})
    .filter(([, d]) => docState(d, on).state !== "expired")
    .map(([id]) => id)
    .sort();
}

export interface Reminder {
  kind: "check_status" | "escalate" | "doc_expiring" | "doc_expired";
  id: string; // scheme or document id
  name: string;
  days: number;
}

/** Everything that needs attention for one family, most pressing first. */
export function reminders(
  apps: Record<string, Application> | undefined,
  docs: Record<string, HeldDoc> | undefined,
  docNames: Record<string, string> = {},
  on: string = today(),
): Reminder[] {
  const out: Reminder[] = [];
  for (const a of Object.values(apps ?? {})) {
    const f = followUp(a, on);
    if (!f) continue;
    if (f.escalate) out.push({ kind: "escalate", id: a.scheme_id, name: a.scheme_name, days: f.daysSinceApplied });
    else if (f.due) out.push({ kind: "check_status", id: a.scheme_id, name: a.scheme_name, days: f.daysSinceCheck });
  }
  for (const [id, d] of Object.entries(docs ?? {})) {
    const s = docState(d, on);
    const name = d.name ?? docNames[id] ?? id;
    if (s.state === "expired") out.push({ kind: "doc_expired", id, name, days: -(s.daysLeft ?? 0) });
    if (s.state === "expiring") out.push({ kind: "doc_expiring", id, name, days: s.daysLeft ?? 0 });
  }
  const rank = { doc_expired: 0, escalate: 1, doc_expiring: 2, check_status: 3 } as const;
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || a.name.localeCompare(b.name));
}
