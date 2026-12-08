import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HouseholdResultView, seedHousehold } from "../components/HouseholdView";
import { newFamily } from "../families";
import type { ChatResponse, Decision, HouseholdResult } from "../types";

const fields = [
  { id: "age", type: "int" as const, choices: null, question: {}, scope: "person" as const },
  { id: "owns_cultivable_land", type: "bool" as const, choices: null, question: {}, scope: "household" as const },
  { id: "has_daughter", type: "bool" as const, choices: null, question: {}, scope: "person" as const, derived: true },
  { id: "daughter_age", type: "int" as const, choices: null, question: {}, scope: "person" as const, derived: true },
];

const dec = (id: string, name: string): Decision => ({
  scheme_id: id,
  scheme_name: name,
  status: "eligible",
  verified: false,
  benefit: "",
  failed_rules: [],
  missing_fields: [],
  missing_documents: [],
  trace: [],
  source: { url: "https://x", clause: "TODO" },
});

describe("seedHousehold", () => {
  it("starts from the chat answers: household facts shared, derived facts become a daughter", () => {
    const f = newFamily("Ravi");
    f.last = { profile: { age: 36, owns_cultivable_land: true, has_daughter: true, daughter_age: 6 } } as unknown as ChatResponse;
    const hh = seedHousehold(f, fields, "en");
    expect(hh.shared).toEqual({ owns_cultivable_land: true });
    expect(hh.members[0]).toMatchObject({ name: "Ravi", relation: "self", profile: { age: 36 } });
    expect(hh.members[0].profile).not.toHaveProperty("has_daughter");
    expect(hh.members[1]).toMatchObject({ name: "Daughter", relation: "daughter", profile: { age: 6, gender: "female" } });
  });
});

describe("HouseholdResultView", () => {
  const result: HouseholdResult = {
    total_eligible: 3,
    members: [
      { member_id: "m1", name: "Ravi", relation: "self", profile: { age: 36 }, eligible: [dec("atal_pension", "APY")], needs_info: [], ineligible: [], deadlines: [], plan: null },
      { member_id: "m2", name: "Priya", relation: "daughter", profile: { age: 6 }, eligible: [], needs_info: [], ineligible: [dec("atal_pension", "APY")], deadlines: [], plan: null },
    ],
    household_schemes: [
      { scheme_id: "pm_kisan", scheme_name: "PM-KISAN", benefit: "", verified: false, status: "eligible", applicant: "m1", eligible_members: ["m1"] },
    ],
    questions: [
      { field: "owns_cultivable_land", type: "bool", choices: null, question: { en: "Does your family own farm land?" }, member_id: null },
      { field: "is_income_tax_payer", type: "bool", choices: null, question: { en: "Did you pay income tax?" }, member_id: "m2" },
    ],
  };

  it("shows family schemes, each member's benefits, and questions grouped by person", async () => {
    const answered: [string, string | null, unknown][] = [];
    const user = userEvent.setup();
    render(
      <HouseholdResultView
        result={result}
        household={{ members: [], shared: {} }}
        lang="en"
        busy={false}
        onAnswer={(q, v) => answered.push([q.field, q.member_id, v])}
      />,
    );
    expect(screen.getByText("3 benefit(s) found across 2 people")).toBeInTheDocument();
    const family = screen.getByRole("region", { name: /For the whole family/ });
    expect(within(family).getByText("One application per family")).toBeInTheDocument();
    expect(within(family).getByText("Can apply: Ravi")).toBeInTheDocument();
    expect(screen.getByText("✓ PM-KISAN (applies)")).toBeInTheDocument();
    expect(screen.getByText("Nothing yet")).toBeInTheDocument(); // Priya
    expect(screen.getByText("About the family")).toBeInTheDocument();
    expect(screen.getByText("About Priya")).toBeInTheDocument();
    const q = screen.getByRole("group", { name: "Did you pay income tax?" });
    await user.click(within(q).getByRole("button", { name: /No/ }));
    expect(answered).toEqual([["is_income_tax_payer", "m2", false]]);
  });
});
