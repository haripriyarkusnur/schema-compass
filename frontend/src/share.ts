// Taking a plan out of the app: a text to send, a calendar file, and a backup.
// Everything is made on this device. Nothing is sent unless the person sends it.
import { t } from "./i18n";
import { newFamily, type Family } from "./families";
import { offlineChat } from "./offline/chat";
import type { OfflineKB } from "./offline/engine";
import { CHECK_EVERY_DAYS, EXPIRY_WARN_DAYS, today, type Application, type AppStatus, type HeldDoc } from "./tracker";
import type { HMember, HouseholdInput, Lang, Relation } from "./types";

// ------------------------------------------------------------------ text to send

/** Schemes and steps as plain text. No answers (age, income ...) and no family name. */
export function planText(f: Family, lang: Lang): string {
  const eligible = f.last?.results?.eligible ?? [];
  const steps = f.plan?.steps ?? [];
  const out = [`*${t("appName", lang)}*`];
  if (eligible.length) out.push("", `${t("eligible", lang)}:`, ...eligible.map((d) => `• ${d.scheme_name}`));
  if (steps.length)
    out.push("", `${t("stepsToDo", lang)}:`, ...steps.map((s) => `${s.order}. ${s.name}${s.issued_by ? ` (${s.issued_by})` : ""}`));
  out.push("", t("notice", lang));
  return out.join("\n");
}

/** Opens WhatsApp with the text ready; the person picks who gets it and presses send. */
export const whatsappUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

// ------------------------------------------------------------------ calendar

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export interface CalendarEvent {
  uid: string;
  date: string; // YYYY-MM-DD
  title: string;
}

/**
 * Only things with a real date: when to check an application again, and when a document is
 * about to expire. Age limits are not included, because the app knows an age, not a birthday.
 */
export function calendarEvents(f: Family, lang: Lang, on: string = today()): CalendarEvent[] {
  const notPast = (d: string) => (d < on ? on : d);
  const out: CalendarEvent[] = [];
  for (const a of Object.values(f.applications ?? {})) {
    if (a.status === "paid" || a.status === "rejected") continue;
    out.push({
      uid: `check-${a.scheme_id}-${f.id}`,
      date: notPast(addDays(a.lastChecked ?? a.appliedOn, CHECK_EVERY_DAYS)),
      title: t("calCheck", lang, { name: a.scheme_name }),
    });
  }
  for (const [id, d] of Object.entries(f.documents ?? {})) {
    if (!d.expiresOn) continue;
    out.push({
      uid: `renew-${id}-${f.id}`,
      date: notPast(addDays(d.expiresOn, -EXPIRY_WARN_DAYS)),
      title: t("calRenew", lang, { name: d.name ?? id, date: d.expiresOn }),
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const escapeIcs = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Lines may hold at most 75 bytes (RFC 5545), counted in UTF-8 and never splitting a letter. */
function fold(line: string): string {
  const enc = new TextEncoder();
  let out = "";
  let used = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (used + n > 73) {
      out += "\r\n ";
      used = 1;
    }
    out += ch;
    used += n;
  }
  return out;
}

export function toIcs(events: CalendarEvent[], stamp: Date = new Date()): string {
  const dt = stamp.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Scheme Compass//EN"];
  for (const e of events)
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}@scheme-compass`,
      `DTSTAMP:${dt}`,
      `DTSTART;VALUE=DATE:${e.date.replace(/-/g, "")}`,
      `SUMMARY:${escapeIcs(e.title)}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcs(e.title)}`,
      "TRIGGER:PT9H",
      "END:VALARM",
      "END:VEVENT",
    );
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function download(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ------------------------------------------------------------------ backup
//
// A backup holds what people entered, never results: on restore the rules are run again,
// so an old or edited file cannot show a wrong "eligible" or a link that was tampered with.

interface SavedFamily {
  id: string;
  label: string;
  profile: Record<string, unknown>;
  applications: Record<string, Application>;
  documents: Record<string, HeldDoc>;
  household?: HouseholdInput;
}

export const savedFamily = (f: Family): SavedFamily => ({
  id: f.id,
  label: f.label,
  // answers still waiting to be sent to the server count too
  profile: { ...f.last?.profile, ...f.pendingSync },
  applications: f.applications ?? {},
  documents: f.documents ?? {},
  household: f.household,
});

export const backupOf = (families: Family[]) => ({
  app: "scheme-compass",
  version: 1,
  savedOn: today(),
  families: families.filter((f) => !f.example).map(savedFamily),
});

export const makeBackup = (families: Family[]): string => JSON.stringify(backupOf(families), null, 2);

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const text = (x: unknown, max = 120) => (typeof x === "string" && x.trim() ? x.slice(0, max) : undefined);
const date = (x: unknown) =>
  typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(`${x}T00:00:00Z`)) ? x : undefined;
const plainValues = (x: unknown): Obj =>
  Object.fromEntries(Object.entries(isObj(x) ? x : {}).filter(([, v]) => ["string", "number", "boolean"].includes(typeof v)));
const STATUSES: AppStatus[] = ["applied", "approved", "paid", "rejected"];
const RELATIONS: Relation[] = ["self", "spouse", "son", "daughter", "father", "mother", "other"];

function readApplications(x: unknown): Record<string, Application> {
  const out: Record<string, Application> = {};
  for (const [id, a] of Object.entries(isObj(x) ? x : {})) {
    if (!isObj(a)) continue;
    const appliedOn = date(a.appliedOn);
    if (!appliedOn || !STATUSES.includes(a.status as AppStatus)) continue;
    out[id] = {
      scheme_id: id,
      scheme_name: text(a.scheme_name) ?? id,
      status: a.status as AppStatus,
      appliedOn,
      reference: text(a.reference, 60),
      lastChecked: date(a.lastChecked),
    };
  }
  return out;
}

function readDocuments(x: unknown): Record<string, HeldDoc> {
  const out: Record<string, HeldDoc> = {};
  for (const [id, d] of Object.entries(isObj(x) ? x : {})) if (isObj(d)) out[id] = { name: text(d.name), expiresOn: date(d.expiresOn) };
  return out;
}

function readHousehold(x: unknown): HouseholdInput | undefined {
  if (!isObj(x) || !Array.isArray(x.members)) return undefined;
  const members = x.members.filter(isObj).flatMap((m): HMember[] => {
    const id = text(m.id);
    if (!id || !RELATIONS.includes(m.relation as Relation)) return [];
    return [{ id, name: typeof m.name === "string" ? m.name.slice(0, 120) : "", relation: m.relation as Relation, profile: plainValues(m.profile) }];
  });
  return members.length ? { members, shared: plainValues(x.shared) } : undefined;
}

/**
 * Families from a backup file, as new entries (nothing already on the device is replaced).
 * An account's copy keeps its ids, so the same family is recognised on every device.
 */
export function readBackup(raw: string, kb: OfflineKB | null, lang: Lang, keepIds = false): Family[] {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("not a backup");
  }
  if (!isObj(data) || data.app !== "scheme-compass" || data.version !== 1 || !Array.isArray(data.families)) throw new Error("not a backup");
  return data.families.filter(isObj).map((s) => {
    const f = newFamily(text(s.label, 60) ?? t("me", lang));
    if (keepIds) f.id = text(s.id, 64) ?? f.id;
    const profile = plainValues(s.profile);
    f.applications = readApplications(s.applications);
    f.documents = readDocuments(s.documents);
    f.household = readHousehold(s.household);
    if (Object.keys(profile).length) {
      f.messages = [{ role: "assistant", content: t(keepIds ? "acOpened" : "restored", lang) }];
      f.pendingSync = profile; // the server session is new: send the answers once
      if (kb) f.last = offlineChat(kb, null, f.sessionId, "", profile, lang, t("notice", lang)).response;
    }
    return f;
  });
}

/** Everything this app keeps in the browser. */
export function clearDevice() {
  for (const k of Object.keys(localStorage)) if (/^(sc-|scheme-compass|scheme_compass)/.test(k)) localStorage.removeItem(k);
}
