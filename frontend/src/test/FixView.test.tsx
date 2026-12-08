import { render, screen, within } from "@testing-library/react";
import { DiagnosisResult } from "../components/FixView";
import type { Diagnosis } from "../types";

const diagnosis: Diagnosis = {
  message: "Payment failed: Aadhaar not seeded",
  recognized: true,
  matches: [
    {
      cause_id: "aadhaar_not_seeded",
      title: "Aadhaar is not linked to your bank account for DBT",
      stage: "payment",
      explanation: "Payments go to the account mapped to your Aadhaar.",
      fix_steps: [
        { order: 1, text: "Visit your bank branch.", office: "Your bank branch", office_url: null, document: "Aadhaar card", document_id: "aadhaar" },
        { order: 2, text: "Check again later.", office: "CSC", office_url: "https://www.csc.gov.in/", document: null, document_id: null },
      ],
      matched_phrases: ["aadhaar not seeded"],
      score: 3,
      applies_to: [],
      verified: false,
      source: { url: "https://dbtbharat.gov.in/", clause: "TODO" },
    },
  ],
};

describe("DiagnosisResult", () => {
  it("shows the cause, ordered fix steps, offices, evidence and the unverified flag", () => {
    render(<DiagnosisResult diagnosis={diagnosis} lang="en" />);
    expect(screen.getByRole("heading", { name: /not linked to your bank account/ })).toBeInTheDocument();
    expect(screen.getByText("Payment problem")).toBeInTheDocument();
    expect(screen.getByText(/Not verified/)).toBeInTheDocument();
    const steps = screen.getAllByRole("listitem");
    expect(steps).toHaveLength(2);
    expect(within(steps[0]).getByText(/Bring: Aadhaar card/)).toBeInTheDocument();
    expect(within(steps[1]).getByRole("link", { name: "CSC" })).toHaveAttribute("href", "https://www.csc.gov.in/");
    expect(screen.getByText(/Matched on: “aadhaar not seeded”/)).toBeInTheDocument();
  });

  it("says it does not recognise a message instead of guessing", () => {
    render(<DiagnosisResult diagnosis={{ message: "hello", recognized: false, matches: [] }} lang="hi" />);
    expect(screen.getByText("हम यह संदेश नहीं पहचानते")).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).toBeNull();
  });
});
