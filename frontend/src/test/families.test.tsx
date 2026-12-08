import { act, render, renderHook, screen, within } from "@testing-library/react";
import { FamiliesView, PrintSheet } from "../components/FamiliesView";
import { checkedKey, loadFamilies, newFamily, useFamilies, type Family } from "../families";
import type { ChatResponse } from "../types";

beforeEach(() => localStorage.clear());

const last = (over: Partial<ChatResponse> = {}): ChatResponse => ({
  session_id: "s1",
  reply: "",
  language: "en",
  profile: { age: 38 },
  held_documents: [],
  questions: [{ field: "owns_cultivable_land", question: "Does your family own farm land?", type: "bool", choices: null }],
  results: {
    eligible: [
      {
        scheme_id: "atal_pension",
        scheme_name: "Atal Pension Yojana (APY)",
        status: "eligible",
        verified: false,
        benefit: "Pension after 60",
        failed_rules: [],
        missing_fields: [],
        missing_documents: [],
        trace: [],
        source: { url: "https://www.pfrda.org.in/", clause: "TODO" },
      },
    ],
    needs_info: [],
    ineligible: [],
    missing_fields: [],
  },
  near_misses: [],
  deadlines: [
    {
      scheme_id: "atal_pension",
      scheme_name: "Atal Pension Yojana (APY)",
      rule_id: "max_age",
      field: "age",
      current: 38,
      closes_at: 41,
      years_left: 3,
      urgency: "soon",
      description: "at most 40",
      verified: false,
      source: { url: "https://www.pfrda.org.in/", clause: "TODO" },
    },
  ],
  plan: null,
  preflight: null,
  notice: "n",
  ...over,
});

describe("families store", () => {
  it("adopts the single-profile data saved by older versions", () => {
    localStorage.setItem("sc-session", JSON.stringify("old-session"));
    localStorage.setItem("sc-messages", JSON.stringify([{ role: "assistant", content: "hi" }]));
    const [f] = loadFamilies("Me");
    expect(f.label).toBe("Me");
    expect(f.sessionId).toBe("old-session");
    expect(f.messages).toHaveLength(1);
  });

  it("keeps families separate and updates the right one by id", () => {
    const { result } = renderHook(() => useFamilies("Me"));
    const first = result.current.active;
    let second!: Family;
    act(() => {
      second = result.current.add("Lakshmi");
    });
    expect(result.current.activeId).toBe(second.id);
    expect(second.sessionId).not.toBe(first.sessionId);
    // a reply for the first family arriving after switching lands on the first family
    act(() => result.current.update(first.id, (f) => ({ messages: [...f.messages, { role: "assistant", content: "late" }] })));
    const byId = Object.fromEntries(result.current.families.map((f) => [f.id, f]));
    expect(byId[first.id].messages).toHaveLength(1);
    expect(byId[second.id].messages).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem("sc-families")!)).toHaveLength(2);
  });

  it("deleting a family removes its ticks; deleting the last one leaves a fresh family", () => {
    const { result } = renderHook(() => useFamilies("Me"));
    const only = result.current.active;
    localStorage.setItem(checkedKey(only.sessionId), JSON.stringify({ aadhaar: true }));
    act(() => result.current.remove(only.id));
    expect(localStorage.getItem(checkedKey(only.sessionId))).toBeNull();
    expect(result.current.families).toHaveLength(1);
    expect(result.current.active.id).not.toBe(only.id);
  });
});

describe("FamiliesView", () => {
  it("summarises each family with its next deadline", () => {
    const a = { ...newFamily("Lakshmi"), last: last() };
    const b = newFamily("Ravi");
    render(
      <FamiliesView
        families={[a, b]}
        activeId={a.id}
        lang="en"
        onOpen={() => {}}
        onAdd={() => {}}
        onRename={() => {}}
        onRemove={() => {}}
        onSavePlan={() => {}}
        onSelect={() => {}}
      />,
    );
    const cards = screen.getAllByRole("listitem");
    expect(within(cards[0]).getByText("Lakshmi")).toBeInTheDocument();
    expect(within(cards[0]).getByText("Open now")).toBeInTheDocument();
    expect(within(cards[0]).getByText(/Join before you turn 41/)).toBeInTheDocument();
    expect(within(cards[1]).getByText("Not started yet")).toBeInTheDocument();
    expect(within(cards[1]).getByRole("button", { name: /Print checklist/ })).toBeDisabled();
  });

  it("prints eligible schemes, deadlines, ticked steps and open questions", () => {
    const f: Family = {
      ...newFamily("Lakshmi"),
      last: last(),
      plan: {
        steps: [
          { order: 1, kind: "obtain_document", target_id: "aadhaar", name: "Aadhaar card", issued_by: "UIDAI", office_url: null, depends_on: [], for_schemes: [], verified: null },
          { order: 2, kind: "apply", target_id: "atal_pension", name: "Atal Pension Yojana (APY)", issued_by: null, office_url: null, depends_on: [], for_schemes: [], verified: false },
        ],
        conflicts: [],
        skipped_documents: [],
        skipped_schemes: [],
      },
    };
    localStorage.setItem(checkedKey(f.sessionId), JSON.stringify({ aadhaar: true }));
    render(<PrintSheet family={f} lang="en" />);
    const sheet = screen.getByRole("article", { name: "Checklist for Lakshmi" });
    expect(within(sheet).getByText(/Join before you turn 41/)).toBeInTheDocument();
    const steps = within(sheet).getAllByRole("listitem").filter((li) => li.closest("ol"));
    expect(steps.map((li) => li.textContent)).toEqual(["☑Aadhaar cardFrom: UIDAI", "☐Atal Pension Yojana (APY)"]);
    expect(within(sheet).getByText("Does your family own farm land?")).toBeInTheDocument();
  });
});
