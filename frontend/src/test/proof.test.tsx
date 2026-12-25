import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProofCard } from "../components/ProofCard";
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
  missing_documents: ["bank_passbook"],
  source: src(),
  trace: [
    { rule_id: "min_age", field: "age", op: "gte", expected: 18, actual: 30, outcome: "pass",
      explanation: "Meets: Applicant is at least 18 years old (your age: 30).", fixable: false, source: src() },
    { rule_id: "max_age", field: "age", op: "lte", expected: 40, actual: 30, outcome: "pass",
      explanation: "Meets: Applicant is at most 40 years old (your age: 30).", fixable: false, source: src("Sec 3(a)") },
  ],
};
const pmk: Decision = { ...apy, scheme_id: "pm_kisan", scheme_name: "PM-KISAN", status: "needs_info" };
const results: Results = { eligible: [apy], needs_info: [pmk], ineligible: [], missing_fields: [] };

describe("ProofCard", () => {
  it("lists each rule met with the answer and its source, and stamps unverified rules", () => {
    render(<ProofCard decision={apy} holder="Ravi" lang="en" onClose={() => {}} />);
    const card = screen.getByRole("dialog", { name: /Eligibility proof: Atal Pension/ });
    expect(within(card).getByText(/For Ravi/)).toBeInTheDocument();
    expect(within(card).getByText("UNVERIFIED.")).toBeInTheDocument();
    expect(within(card).getByText("Applicant is at least 18 years old (your age: 30).")).toBeInTheDocument();
    expect(within(card).getByText(/Sec 3\(a\)/)).toBeInTheDocument();
    expect(within(card).getAllByText(/clause not yet verified/)).toHaveLength(1);
    expect(within(card).getByText("Bank account passbook (savings account)")).toBeInTheDocument();
    expect(within(card).getByText(/not an official decision/)).toBeInTheDocument();
    expect(document.body).toHaveClass("has-print-root");
  });

  it("says when the rules are verified, and never stamps them unverified", () => {
    render(<ProofCard decision={{ ...apy, verified: true }} holder="Ravi" lang="en" onClose={() => {}} />);
    expect(screen.queryByText("UNVERIFIED.")).not.toBeInTheDocument();
    expect(screen.getByText(/checked against the official source/)).toBeInTheDocument();
  });

  it("opens only from eligible schemes, and closes with Escape", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ResultsView results={results} lang="en" holder="Ravi" />);
    expect(screen.getAllByRole("button", { name: /Show the officer/ })).toHaveLength(1);
    await user.click(screen.getByText("Atal Pension Yojana (APY)"));
    await user.click(screen.getByRole("button", { name: /Show the officer/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body).not.toHaveClass("has-print-root");
    unmount();
  });

  it("is not offered when there is no one to name on it", () => {
    render(<ResultsView results={results} lang="en" />);
    expect(screen.queryByRole("button", { name: /Show the officer/ })).not.toBeInTheDocument();
  });
});
