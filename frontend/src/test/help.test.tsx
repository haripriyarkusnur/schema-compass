import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LetterView } from "../components/LetterView";
import { ScamView } from "../components/ScamView";
import { BLANK, buildLetter, formatDate, type LetterInput } from "../letters";
import { offlineChat } from "../offline/chat";
import { OfflineKB } from "../offline/engine";
import fixtures from "../offline/fixtures.json";
import type { Bundle } from "../offline/types";

const bundle = fixtures.bundle as unknown as Bundle;
const kb = new OfflineKB(bundle);

const base: LetterInput = {
  kind: "payment_not_received",
  to: "",
  name: "Lakshmi",
  address: "",
  phone: "",
  scheme: "PM-KISAN",
  reference: "",
  appliedOn: "2026-01-15",
  amount: "",
  details: "",
  place: "",
  date: "2026-06-01",
};

describe("complaint letters", () => {
  it("fills what is known and leaves blanks for the rest, never inventing", () => {
    const l = buildLetter(base, "en");
    expect(l.subject).toBe(`Subject: Benefit under PM-KISAN not received (application no. ${BLANK})`);
    expect(l.text).toContain("I, Lakshmi, applied under PM-KISAN on 15-01-2026");
    expect(l.text).not.toContain("(Rs"); // no amount given: the amount clause is dropped
    expect(l.text).toContain("Date: 01-06-2026");
    expect(l.blanks).toBe(5); // reference (subject and body), address, phone, place
  });

  it("adds the amount and details when given, and writes Hindi and Kannada", () => {
    const l = buildLetter({ ...base, amount: "2000", details: "Status: FTO not generated" }, "en");
    expect(l.text).toContain("not received the benefit (Rs 2000).");
    expect(l.text).toContain("Details: Status: FTO not generated");
    expect(buildLetter(base, "hi").text).toContain("सेवा में,");
    expect(buildLetter({ ...base, kind: "fraud" }, "kn").text).toContain("ವಂಚನೆ");
  });

  it("formats ISO dates the Indian way and keeps other text as typed", () => {
    expect(formatDate("2026-03-09")).toBe("09-03-2026");
    expect(formatDate("March 2026")).toBe("March 2026");
  });
});

describe("offline chat turn", () => {
  it("decides with the saved rules, asks the next questions and records answers to sync", () => {
    const r = offlineChat(kb, null, "s1", "", { age: "35" }, "en", "notice");
    expect(r.accepted).toEqual({ age: 35 });
    expect(r.response.profile).toEqual({ age: 35 });
    expect(r.response.reply).toMatch(/Checked on this device/);
    expect(r.response.questions.length).toBeGreaterThan(0);
    expect(r.response.results!.needs_info.length + r.response.results!.eligible.length + r.response.results!.ineligible.length).toBe(
      bundle.schemes.length,
    );
  });

  it("treats a short typed reply as the answer to a single pending question, rejects bad values", () => {
    const first = offlineChat(kb, null, "s1", "", { age: 35 }, "en", "n").response;
    const one = { ...first, questions: first.questions.slice(0, 1) };
    const field = one.questions[0].field;
    const spec = kb.fields.get(field)!;
    const good = spec.type === "bool" ? "yes" : spec.type === "enum" ? spec.choices![0] : "12";
    expect(offlineChat(kb, one, "s1", good, {}, "en", "n").accepted).toHaveProperty(field);
    const bad = offlineChat(kb, first, "s1", "", { age: "thirty or forty" }, "en", "n");
    expect(bad.accepted).toEqual({});
    expect(bad.response.reply).toMatch(/could not use that answer for 'age'/);
    expect(bad.response.questions[0].field).toBe("age");
  });
});

describe("ScamView", () => {
  it("checks on the device, shows the evidence and how to report, never says safe", async () => {
    const onLetter = vi.fn();
    render(<ScamView lang="en" bundle={bundle} onLetter={onLetter} />);
    expect(screen.getByText(/the message is not sent anywhere/)).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox"), "Your PM-KISAN money is stuck. Share the OTP to release it");
    await userEvent.click(screen.getByRole("button", { name: /check message/i }));
    expect(screen.getByRole("status")).toHaveTextContent(/very likely a scam/i);
    expect(screen.getByText("share otp")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /call 1930/i })).toHaveAttribute("href", "tel:1930");
    await userEvent.click(screen.getByRole("button", { name: /police complaint/i }));
    expect(onLetter).toHaveBeenCalledWith(expect.stringContaining("Share the OTP"));

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Hello, the meeting is at 5." } });
    await userEvent.click(screen.getByRole("button", { name: /check message/i }));
    expect(screen.getByRole("status")).toHaveTextContent("That does not mean it is safe");
    expect(screen.queryByText(/^safe$/i)).toBeNull();
  });

  it("flags look-alike links and marks official ones", async () => {
    render(<ScamView lang="en" bundle={bundle} onLetter={() => {}} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Apply at pmkisan-help.com or pmkisan.gov.in" } });
    await userEvent.click(screen.getByRole("button", { name: /check message/i }));
    expect(screen.getAllByText("pmkisan-help.com").length).toBe(2); // evidence + link list
    expect(screen.getByText(/fake-looking government name/i)).toBeInTheDocument();
    expect(screen.getByText(/government site \(\.gov\.in/i)).toBeInTheDocument();
  });
});

describe("LetterView", () => {
  beforeEach(() => localStorage.clear());

  it("previews as you type, prefills from an application and lists where to send it", async () => {
    render(
      <LetterView
        lang="en"
        senderKey="k"
        channels={bundle.channels}
        applications={{
          pm_kisan: { scheme_id: "pm_kisan", scheme_name: "PM-KISAN", status: "rejected", appliedOn: "2026-02-01", reference: "KA123" },
        }}
      />,
    );
    await userEvent.selectOptions(screen.getByRole("combobox"), "pm_kisan");
    expect(screen.getByText(/Request to review the rejection of my application under PM-KISAN \(application no\. KA123\)/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Your name"), "Ravi");
    expect(screen.getByText(/I, Ravi, applied under PM-KISAN on 01-02-2026/)).toBeInTheDocument();
    expect(localStorage.getItem("k")).toContain("Ravi");
    expect(screen.getByText(/CPGRAMS|pgportal/i, { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText(/blank\(s\) to fill by hand/)).toBeInTheDocument();
  });
});
