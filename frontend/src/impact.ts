// Helper impact report: what a helper (CSC operator, ASHA worker, volunteer) has done on
// this device, as COUNTS ONLY. No names, ages, answers or references leave this function,
// so the report can be shown to a supervisor or funder without exposing any family.
import { readChecked, type Family } from "./families";
import { reminders } from "./tracker";

export interface Impact {
  families: number; // profiles on this device
  started: number; // families with at least one answer and a result
  people: number; // people checked: household members, or 1 per started family
  schemesFound: number; // eligible (family, scheme) pairs
  urgentDeadlines: number; // eligible schemes closing within a year
  deadlines: number; // all deadlines found
  applied: number; // applications recorded (any status)
  approved: number; // approved or paid
  paid: number;
  rejected: number;
  stepsDone: number;
  stepsTotal: number;
  documents: number; // documents held in wallets
  needAttention: number; // families with a reminder due now
}

export function impact(families: Family[]): Impact {
  const out: Impact = {
    families: families.length,
    started: 0,
    people: 0,
    schemesFound: 0,
    urgentDeadlines: 0,
    deadlines: 0,
    applied: 0,
    approved: 0,
    paid: 0,
    rejected: 0,
    stepsDone: 0,
    stepsTotal: 0,
    documents: 0,
    needAttention: 0,
  };
  for (const f of families) {
    const results = f.last?.results;
    const started = !!results && Object.keys(f.last?.profile ?? {}).length > 0;
    const household = f.householdResult?.members.length ?? 0;
    if (started) out.started += 1;
    out.people += household || (started ? 1 : 0);
    // a household check covers the family; otherwise the single-person result
    out.schemesFound += f.householdResult ? f.householdResult.total_eligible : (results?.eligible.length ?? 0);
    const deadlines = f.last?.deadlines ?? [];
    out.deadlines += deadlines.length;
    out.urgentDeadlines += deadlines.filter((d) => d.urgency === "urgent").length;
    for (const a of Object.values(f.applications ?? {})) {
      out.applied += 1;
      if (a.status === "approved" || a.status === "paid") out.approved += 1;
      if (a.status === "paid") out.paid += 1;
      if (a.status === "rejected") out.rejected += 1;
    }
    const steps = f.plan?.steps ?? [];
    const checked = readChecked(f.sessionId);
    out.stepsTotal += steps.length;
    out.stepsDone += steps.filter((s) => checked[s.target_id]).length;
    out.documents += Object.keys(f.documents ?? {}).length;
    if (reminders(f.applications, f.documents).length) out.needAttention += 1;
  }
  return out;
}
