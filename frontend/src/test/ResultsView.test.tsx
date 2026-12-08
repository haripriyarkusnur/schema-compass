import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ResultsView } from "../components/ResultsView";
import type { Decision, Results } from "../types";

const src = (clause = "TODO") => ({ url: "https://pfrda.org.in/apy", clause });

const apy: Decision = {
  scheme_id: "atal_pension",
  scheme_name: "Atal Pension Yojana (APY)",
  status: "eligible",
  verified: false,
  benefit: "Pension after 60",
  failed_rules: [],
  missing_fields: [],
  missing_documents: [],
  source: src(),
  trace: [
    { rule_id: "min_age", field: "age", op: "gte", expected: 18, actual: 30, outcome: "pass",
      explanation: "Meets: Applicant is at least 18 years old (your age: 30).", fixable: false, source: src() },
    { rule_id: "max_age", field: "age", op: "lte", expected: 40, actual: 30, outcome: "pass",
      explanation: "Meets: Applicant is at most 40 years old (your age: 30).", fixable: false, source: src("Sec 3(a)") },
  ],
};

const pmk: Decision = {
  ...apy,
  scheme_id: "pm_kisan",
  scheme_name: "PM-KISAN",
  status: "needs_info",
  verified: true,
  missing_fields: ["owns_cultivable_land"],
  trace: [
    { rule_id: "owns_land", field: "owns_cultivable_land", op: "is_true", expected: null, actual: null,
      outcome: "unknown", explanation: "Unknown: we need your 'owns_cultivable_land'.", fixable: false, source: src("Para 2.1") },
  ],
};

const ssy: Decision = { ...apy, scheme_id: "ssy", scheme_name: "Sukanya Samriddhi", status: "ineligible", trace: [] };

const results: Results = { eligible: [apy], needs_info: [pmk], ineligible: [ssy], missing_fields: [] };

describe("ResultsView", () => {
  it("groups schemes by status with counts", () => {
    render(<ResultsView results={results} lang="en" />);
    const eligible = screen.getByRole("region", { name: /Eligible/ });
    expect(within(eligible).getByText("Atal Pension Yojana (APY)")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /Need more information/ })).toHaveTextContent("PM-KISAN");
    expect(screen.getByRole("region", { name: /Not eligible/ })).toHaveTextContent("Sukanya Samriddhi");
    expect(eligible).toHaveTextContent("(1)");
  });

  it("shows a visible verified / not verified badge", () => {
    render(<ResultsView results={results} lang="en" />);
    const eligible = screen.getByRole("region", { name: /Eligible/ });
    expect(within(eligible).getByText(/Not verified/)).toBeInTheDocument();
    const needs = screen.getByRole("region", { name: /Need more information/ });
    expect(within(needs).getByText(/✓ Verified/)).toBeInTheDocument();
  });

  it("expands to the rule-by-rule trace with source links and TODO clauses flagged", async () => {
    render(<ResultsView results={results} lang="en" />);
    const summary = screen.getByText("Atal Pension Yojana (APY)");
    const details = summary.closest("details")!;
    expect(details.open).toBe(false);
    await userEvent.click(summary);
    expect(details.open).toBe(true);
    const items = within(details).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("at least 18 years old");
    expect(within(items[0]).getByRole("link", { name: "pfrda.org.in" })).toHaveAttribute("href", "https://pfrda.org.in/apy");
    expect(items[0]).toHaveTextContent("clause not yet verified");
    expect(items[1]).toHaveTextContent("Sec 3(a)");
  });

  it("renders localized headings (Hindi)", () => {
    render(<ResultsView results={results} lang="hi" />);
    expect(screen.getByRole("heading", { name: /पात्र नहीं/ })).toBeInTheDocument();
  });

  it("shows an empty state when there are no results", () => {
    render(<ResultsView results={null} lang="en" />);
    expect(screen.getByText(/No results yet/)).toBeInTheDocument();
  });
});

describe("deadlines", () => {
  it("lists closing windows with urgency, in the chosen language", async () => {
    const { Deadlines } = await import("../components/Deadlines");
    const dl = {
      scheme_id: "atal_pension",
      scheme_name: "Atal Pension Yojana (APY)",
      rule_id: "max_age",
      field: "age",
      current: 38,
      closes_at: 41,
      years_left: 3,
      urgency: "soon" as const,
      description: "at most 40",
      verified: false,
      source: { url: "https://www.pfrda.org.in/", clause: "TODO" },
    };
    const { unmount } = render(<Deadlines deadlines={[dl]} lang="en" />);
    expect(screen.getByRole("region", { name: /Don't miss these deadlines/ })).toBeInTheDocument();
    expect(screen.getByText(/Join before you turn 41/)).toBeInTheDocument();
    expect(screen.getByText("Soon")).toBeInTheDocument();
    unmount();
    render(<Deadlines deadlines={[{ ...dl, field: "daughter_age", closes_at: 10 }]} lang="hi" />);
    expect(screen.getByText(/बेटी के 10 वर्ष/)).toBeInTheDocument();
  });
});
