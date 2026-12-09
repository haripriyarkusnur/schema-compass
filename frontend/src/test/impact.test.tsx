import { render, screen, within } from "@testing-library/react";
import { ImpactReport, impactText } from "../components/ImpactReport";
import { checkedKey, newFamily, type Family } from "../families";
import { impact } from "../impact";
import type { ChatResponse, Decision, HouseholdResult } from "../types";

beforeEach(() => localStorage.clear());

const decision = (id: string): Decision => ({
  scheme_id: id, scheme_name: id, status: "eligible", verified: false, benefit: "", failed_rules: [],
  missing_fields: [], missing_documents: [], trace: [], source: { url: "https://x.gov.in/", clause: "TODO" },
});

const last = (eligible: string[], urgent = 0): ChatResponse =>
  ({
    session_id: "s", reply: "", language: "en", profile: { age: 38 }, held_documents: [], questions: [],
    results: { eligible: eligible.map(decision), needs_info: [], ineligible: [], missing_fields: [] },
    near_misses: [], plan: null, preflight: null, notice: "n",
    deadlines: Array.from({ length: urgent }, (_, i) => ({ scheme_id: `d${i}`, urgency: "urgent" })),
  }) as unknown as ChatResponse;

function families(): Family[] {
  const a: Family = {
    ...newFamily("Ravi Kumar"),
    last: last(["apy", "pmk"], 1),
    plan: { steps: [{ target_id: "aadhaar" }, { target_id: "apy" }] } as unknown as Family["plan"],
    applications: {
      apy: { scheme_id: "apy", scheme_name: "APY", status: "paid", appliedOn: "2026-01-01", reference: "APY-55821" },
      pmk: { scheme_id: "pmk", scheme_name: "PM-KISAN", status: "applied", appliedOn: "2020-01-01" },
    },
    documents: { aadhaar: {}, ration_card: {} },
  };
  localStorage.setItem(checkedKey(a.sessionId), JSON.stringify({ aadhaar: true }));
  const b: Family = {
    ...newFamily("Lakshmi Devi"),
    last: last(["apy"]),
    householdResult: { members: [{}, {}, {}], total_eligible: 4 } as unknown as HouseholdResult,
  };
  const empty = newFamily("Not started");
  return [a, b, empty];
}

describe("impact", () => {
  it("counts families, people, benefits, applications, steps and documents", () => {
    const m = impact(families());
    expect(m).toMatchObject({
      families: 3, started: 2, people: 4, schemesFound: 6, urgentDeadlines: 1, applied: 2,
      approved: 1, paid: 1, rejected: 0, stepsDone: 1, stepsTotal: 2, documents: 2, needAttention: 1,
    });
  });

  it("never includes names, answers or references", () => {
    const text = impactText(impact(families()), "en");
    expect(text).toMatch(/Families helped: 2/);
    for (const secret of ["Ravi", "Lakshmi", "APY-55821", "38"]) expect(text).not.toContain(secret);
    render(<ImpactReport families={families()} lang="en" />);
    const report = screen.getByRole("region", { name: "Your impact" });
    expect(report).not.toHaveTextContent("Ravi");
    expect(within(report).getByText("Benefits found").nextSibling).toHaveTextContent("6");
  });

  it("is hidden until a family has been checked", () => {
    const { container } = render(<ImpactReport families={[newFamily("Me")]} lang="en" />);
    expect(container).toBeEmptyDOMElement();
  });
});
