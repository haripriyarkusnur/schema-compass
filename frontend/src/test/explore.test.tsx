// Explore re-runs the parity-tested engine on changed profiles; these tests pin what it
// derives from that (life map bands, what-if levers, document leverage) and the view.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ExploreView, shortName } from "../components/ExploreView";
import { diff, documentLeverage, levers, lifeEvents, lifeMap, runs } from "../explore";
import fixtures from "../offline/fixtures.json";
import { OfflineKB, evaluateAll } from "../offline/engine";
import type { Bundle } from "../offline/types";

const kb = new OfflineKB(fixtures.bundle as unknown as Bundle);

describe("life map", () => {
  const rows = lifeMap(kb, { age: 34, has_savings_bank_account: true, is_income_tax_payer: false, is_indian_citizen: true });
  const row = (id: string) => rows.find((r) => r.scheme_id === id)!;

  it("follows the age rules at every age", () => {
    const apy = row("atal_pension");
    expect(apy.byAge[17]).toBe("ineligible");
    expect(apy.byAge[18]).toBe("eligible");
    expect(apy.byAge[40]).toBe("eligible");
    expect(apy.byAge[41]).toBe("ineligible");
    expect(row("ab_pmjay_senior").opensAt).toBe(70);
  });

  it("puts what is open now first", () => {
    expect(rows[0].now).toBe("eligible");
  });

  it("lists windows that close and open, soonest first", () => {
    const ev = lifeEvents(rows, 34);
    expect(ev[0]).toMatchObject({ scheme_id: "atal_pension", kind: "closes", age: 41, inYears: 7 });
    expect(ev.find((e) => e.scheme_id === "ab_pmjay_senior")).toMatchObject({ kind: "opens", age: 70, inYears: 36 });
    expect(ev.map((e) => e.inYears)).toEqual([...ev.map((e) => e.inYears)].sort((a, b) => a - b));
  });

  it("merges equal neighbours into runs", () => {
    expect(runs(["ineligible", "eligible", "eligible", "needs_info"])).toEqual([
      { from: 0, to: 0, status: "ineligible" },
      { from: 1, to: 2, status: "eligible" },
      { from: 3, to: 3, status: "needs_info" },
    ]);
  });
});

describe("what if", () => {
  const profile = { age: 34, has_savings_bank_account: false };

  it("finds the bank account as the biggest fixable lever", () => {
    const top = levers(kb, profile)[0];
    expect(top).toMatchObject({ field: "has_savings_bank_account", value: true, fixable: true });
    expect(top.better.map((c) => c.scheme_id)).toEqual(expect.arrayContaining(["atal_pension", "pmjjby", "pmsby"]));
    expect(top.worse.map((c) => c.scheme_id)).toEqual(["pmjdy"]); // Jan Dhan is for people without an account
  });

  it("only offers answers that open something", () => {
    for (const l of levers(kb, profile)) expect(l.better.length).toBeGreaterThan(0);
  });

  it("diff reports both directions", () => {
    const d = diff(evaluateAll(kb, profile), evaluateAll(kb, { ...profile, has_savings_bank_account: true }));
    expect(d.better.length).toBeGreaterThan(0);
    expect(d.worse.map((c) => c.scheme_id)).toEqual(["pmjdy"]);
  });
});

describe("document leverage", () => {
  it("counts open schemes per missing document, Aadhaar first", () => {
    const ds = evaluateAll(kb, { age: 34 });
    const lev = documentLeverage(kb, ds, []);
    expect(lev[0].doc).toBe("aadhaar");
    expect(lev[0].schemes.length).toBe(ds.filter((d) => d.status !== "ineligible").length);
  });

  it("skips documents already held, including what they need", () => {
    const ds = evaluateAll(kb, { age: 34 });
    expect(documentLeverage(kb, ds, ["aadhaar"]).map((l) => l.doc)).not.toContain("aadhaar");
  });
});

describe("ExploreView", () => {
  it("asks for data when no rules are saved", () => {
    render(<ExploreView kb={null} profile={{}} held={[]} lang="en" />);
    expect(screen.getByText(/needs the scheme rules/)).toBeInTheDocument();
  });

  it("shows the life map and switches to what-if, where a switch changes the count", () => {
    render(<ExploreView kb={kb} profile={{ age: 34, has_savings_bank_account: false }} held={[]} lang="en" />);
    expect(screen.getByText("You: 34")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /What if/ }));
    const lever = screen.getAllByRole("button", { pressed: false })[0];
    expect(lever).toHaveTextContent(/savings bank account/);
    fireEvent.click(lever);
    expect(lever).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Clear changes" })).toBeInTheDocument();
  });

  it("opens on the mode named in the link and highlights a scheme's documents", () => {
    const { container } = render(<ExploreView kb={kb} profile={{ age: 34 }} held={[]} lang="en" initialMode="graph" />);
    expect(screen.getByText("Get this document next")).toBeInTheDocument();
    const svg = container.querySelector("svg.kg")!;
    const apy = within(svg as unknown as HTMLElement).getByText("APY").closest("g")!;
    fireEvent.click(apy);
    expect(apy).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelectorAll(".kg-node.kg-dim").length).toBeGreaterThan(0);
  });

  it("shortens names to their acronym", () => {
    expect(shortName("Atal Pension Yojana (APY)")).toBe("APY");
    expect(shortName("No acronym")).toBe("No acronym");
  });
});
