import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ApplyHelp } from "../components/ApplyHelp";
import { CompareSchemes } from "../components/CompareSchemes";
import { MyPage, nextAction } from "../components/MyPage";
import { EXAMPLES } from "../examples";
import { newFamily, type Family } from "../families";
import { offlineChat } from "../offline/chat";
import { OfflineKB, evaluateAll } from "../offline/engine";
import fixtures from "../offline/fixtures.json";
import type { Bundle } from "../offline/types";
import { calendarEvents, makeBackup, planText, readBackup, toIcs, whatsappUrl } from "../share";

const kb = new OfflineKB(fixtures.bundle as unknown as Bundle);
const family = (over: Partial<Family> = {}, answers: Record<string, unknown> = EXAMPLES[0].answers): Family => {
  const f = newFamily("Asha");
  return { ...f, last: offlineChat(kb, null, f.sessionId, "", answers, "en", "n").response, ...over };
};
const applied = { scheme_id: "pm_kisan", scheme_name: "PM-KISAN", status: "applied" as const, appliedOn: "2026-01-01", reference: "R1" };

describe("examples", () => {
  it.each(EXAMPLES)("$id answers every question and qualifies for several schemes", ({ answers }) => {
    const ds = evaluateAll(kb, answers);
    expect(ds.filter((d) => d.status === "needs_info").map((d) => [d.scheme_id, d.missing_fields])).toEqual([]);
    expect(ds.filter((d) => d.status === "eligible").length).toBeGreaterThanOrEqual(3);
  });
});

describe("sharing", () => {
  it("sends schemes and steps, never the name or the answers", () => {
    const text = planText(family(), "en");
    expect(text).toContain("PM-KISAN");
    expect(text).not.toMatch(/Asha|9000|Karnataka/);
    expect(decodeURIComponent(whatsappUrl(text).split("text=")[1])).toBe(text);
  });

  it("puts only real dates in the calendar, never in the past", () => {
    const f = family({ applications: { pm_kisan: applied }, documents: { aadhaar: {}, income: { name: "Income, certificate", expiresOn: "2026-06-30" } } });
    expect(calendarEvents(f, "en", "2026-01-10").map((e) => e.date)).toEqual(["2026-01-31", "2026-05-31"]);
    expect(calendarEvents(f, "en", "2026-03-01")[0].date).toBe("2026-03-01");
    expect(calendarEvents({ ...f, documents: {}, applications: { a: { ...applied, status: "paid" } } }, "en")).toEqual([]);
  });

  it("writes a valid calendar file: escaped text, CRLF, lines of at most 75 bytes", () => {
    const ics = toIcs([{ uid: "x", date: "2026-05-31", title: "ಅರ್ಜಿಯ ಸ್ಥಿತಿ ನೋಡಿ, ".repeat(6) }], new Date("2026-01-01T00:00:00Z"));
    expect(ics).toContain("DTSTART;VALUE=DATE:20260531\r\n");
    expect(ics).toContain("DTSTAMP:20260101T000000Z");
    expect(ics).toContain("\\,");
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});

describe("backup", () => {
  it("round-trips answers and recomputes results from the rules", () => {
    const f = family({ applications: { pm_kisan: applied }, documents: { aadhaar: { name: "Aadhaar" } } });
    const [back] = readBackup(makeBackup([f]), kb, "en");
    expect(back.label).toBe("Asha");
    expect(back.id).not.toBe(f.id);
    expect(back.last?.results?.eligible.map((d) => d.scheme_id)).toEqual(f.last?.results?.eligible.map((d) => d.scheme_id));
    expect(back.applications?.pm_kisan).toMatchObject({ reference: "R1", status: "applied" });
    expect(back.pendingSync).toEqual(f.last?.profile);
  });

  it("leaves examples out, and ignores anything it does not recognise", () => {
    expect(JSON.parse(makeBackup([family({ example: "farmer" })])).families).toEqual([]);
    const raw = JSON.stringify({
      app: "scheme-compass",
      version: 1,
      families: [
        "junk",
        { label: 5, profile: { age: 30, x: { y: 1 } }, applications: { a: { status: "won", appliedOn: "2026-01-01" }, b: { status: "paid", appliedOn: "soon" } }, household: { members: [{ id: 1 }] }, last: { results: "forged" } },
      ],
    });
    const [f, ...rest] = readBackup(raw, kb, "en");
    expect(rest).toEqual([]);
    expect(f.last?.profile).toEqual({ age: 30 });
    expect(f.applications).toEqual({});
    expect(f.household).toBeUndefined();
    expect(() => readBackup("{}", kb, "en")).toThrow();
    expect(() => readBackup("nope", kb, "en")).toThrow();
  });
});

describe("MyPage", () => {
  const props = (f: Family) => ({ family: f, families: [f], reminders: [], kb, lang: "en" as const, onRestore: vi.fn(), onDeleteAll: vi.fn() });

  it("shows this family's own numbers and the next step", () => {
    const f = family({ applications: { pm_kisan: applied }, documents: { aadhaar: {} } });
    render(<MyPage {...props(f)} />);
    const stat = (name: RegExp) => within(screen.getByRole("link", { name })).getByText(/^\d+$/).textContent;
    expect(stat(/Eligible/)).toBe(String(f.last!.results!.eligible.length));
    expect(stat(/Applications/)).toBe("1");
    expect(stat(/Documents ready/)).toBe("1");
    expect(screen.getByText("Make your step-by-step plan")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", expect.stringContaining("https://wa.me/?text="));
  });

  it("starts empty: nothing invented, nothing to share", () => {
    const f = newFamily("Me");
    render(<MyPage {...props(f)} />);
    expect(nextAction(f, []).key).toBe("nextStart");
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).toBeNull();
    expect(screen.getByRole("button", { name: /calendar/ })).toBeDisabled();
  });

  it("restores a backup file, and says so when the file is not one", async () => {
    const p = props(family());
    render(<MyPage {...p} />);
    const input = screen.getByLabelText("Open a backup", { selector: "input" });
    const file = (s: string) => Object.assign(new File([s], "b.json"), { text: async () => s });
    fireEvent.change(input, { target: { files: [file("nope")] } });
    expect(await screen.findByText(/not a Scheme Compass backup/)).toBeInTheDocument();
    fireEvent.change(input, { target: { files: [file(makeBackup([p.family]))] } });
    await waitFor(() => expect(p.onRestore).toHaveBeenCalledTimes(1));
  });

  it("deletes only after confirming", () => {
    const p = props(family());
    render(<MyPage {...p} />);
    const ask = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: /Delete everything/ }));
    expect(p.onDeleteAll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Delete everything/ }));
    expect(p.onDeleteAll).toHaveBeenCalledTimes(1);
    ask.mockRestore();
  });
});

describe("CompareSchemes", () => {
  it("compares at most three schemes using the engine's own results", () => {
    render(<CompareSchemes kb={kb} profile={EXAMPLES[0].answers} held={["aadhaar"]} lang="en" />);
    const table = () => screen.getByRole("table");
    expect(within(table()).getAllByRole("columnheader")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "IGNOAPS" }));
    expect(within(table()).getAllByRole("columnheader")).toHaveLength(3);
    expect(within(table()).getByText("Not eligible")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PMUY" })).toBeDisabled();
  });
});

describe("ApplyHelp", () => {
  it("counts the documents already held and links to the official site", () => {
    render(<ApplyHelp schemeId="pm_kisan" kb={kb} held={["aadhaar"]} lang="en" />);
    expect(screen.getByText(/1 of 3 documents ready/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /pmkisan.gov.in/ })).toHaveAttribute("href", "https://pmkisan.gov.in/");
  });
});
