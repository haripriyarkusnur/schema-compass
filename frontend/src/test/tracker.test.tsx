import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { TrackApply } from "../components/TrackApply";
import { Wallet } from "../components/Wallet";
import { daysBetween, docState, followUp, reminders, usableDocuments, type Application, type HeldDoc } from "../tracker";

const app = (over: Partial<Application> = {}): Application => ({
  scheme_id: "apy",
  scheme_name: "APY",
  status: "applied",
  appliedOn: "2026-01-01",
  ...over,
});

describe("tracker logic", () => {
  it("counts whole days across month ends and DST", () => {
    expect(daysBetween("2026-01-31", "2026-03-01")).toBe(29);
    expect(daysBetween("2026-03-28", "2026-04-02")).toBe(5);
  });

  it("asks to check every 30 days and escalates after 90 days of waiting", () => {
    expect(followUp(app(), "2026-01-30")).toMatchObject({ due: false, escalate: false, daysSinceApplied: 29 });
    expect(followUp(app(), "2026-01-31")).toMatchObject({ due: true, escalate: false });
    expect(followUp(app({ lastChecked: "2026-01-31" }), "2026-02-15")?.due).toBe(false);
    expect(followUp(app({ lastChecked: "2026-03-31" }), "2026-04-01")).toMatchObject({ due: false, escalate: true });
    // approved applications are followed up but not escalated; finished ones are done
    expect(followUp(app({ status: "approved" }), "2026-06-01")).toMatchObject({ due: true, escalate: false });
    expect(followUp(app({ status: "paid" }), "2026-06-01")).toBeNull();
    expect(followUp(app({ status: "rejected" }), "2026-06-01")).toBeNull();
  });

  it("classifies documents by expiry and leaves expired ones out of the plan", () => {
    const docs: Record<string, HeldDoc> = {
      aadhaar: {},
      income: { name: "Income certificate", expiresOn: "2026-02-10" },
      caste: { name: "Caste certificate", expiresOn: "2025-12-31" },
    };
    expect(docState(docs.aadhaar, "2026-01-15").state).toBe("valid");
    expect(docState(docs.income, "2026-01-15")).toEqual({ state: "expiring", daysLeft: 26 });
    expect(docState(docs.income, "2026-01-01").state).toBe("valid"); // 40 days left
    expect(docState(docs.caste, "2026-01-15")).toEqual({ state: "expired", daysLeft: -15 });
    expect(usableDocuments(docs, "2026-01-15")).toEqual(["aadhaar", "income"]);
  });

  it("lists reminders most pressing first", () => {
    const out = reminders(
      { a: app({ scheme_id: "a", scheme_name: "Alpha", appliedOn: "2026-01-01" }), b: app({ scheme_id: "b", scheme_name: "Beta", appliedOn: "2026-03-01" }) },
      { caste: { name: "Caste certificate", expiresOn: "2026-03-01" }, income: { name: "Income certificate", expiresOn: "2026-04-20" } },
      {},
      "2026-04-05",
    );
    expect(out.map((r) => [r.kind, r.name, r.days])).toEqual([
      ["doc_expired", "Caste certificate", 35],
      ["escalate", "Alpha", 94],
      ["doc_expiring", "Income certificate", 15],
      ["check_status", "Beta", 35],
    ]);
  });
});

describe("TrackApply", () => {
  function Harness({ initial }: { initial?: Application }) {
    const [a, setA] = useState<Application | undefined>(initial);
    return <TrackApply schemeId="apy" schemeName="APY" app={a} lang="en" onChange={(x) => setA(x ?? undefined)} />;
  }

  it("records an application with its reference, then tracks status", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: /I've applied/ }));
    await user.type(screen.getByLabelText(/reference no/), "APY-123");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/Applied 0 day\(s\) ago · #APY-123/)).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox"), "rejected");
    expect(screen.getByRole("link", { name: /Find out why/ })).toHaveAttribute("href", "#fix");
    expect(screen.queryByRole("button", { name: /I checked today/ })).toBeNull(); // finished
  });
});

describe("Wallet", () => {
  it("marks documents held, with an expiry state", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [docs, setDocs] = useState<Record<string, HeldDoc>>({});
      return (
        <Wallet
          catalog={[{ id: "aadhaar", name: "Aadhaar card", issued_by_name: "UIDAI", fields: [] }]}
          docs={docs}
          lang="en"
          onChange={setDocs}
        />
      );
    }
    render(<Harness />);
    await user.click(screen.getByRole("checkbox", { name: "Aadhaar card" }));
    expect(screen.getByText("OK")).toBeInTheDocument();
    const date = screen.getByLabelText(/Expires on/);
    await user.type(date, "2020-01-01");
    expect(screen.getByText("Expired")).toBeInTheDocument();
  });
});
