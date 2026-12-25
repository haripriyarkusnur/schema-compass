import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import data from "../dataText.json";
import { errorText, localize, localizeFamily, localizeReply, sentence, tr, trLabel } from "../dataText";
import { newFamily } from "../families";
import { STRINGS } from "../i18n";
import { plainRule } from "../names";
import { OfflineKB } from "../offline/engine";
import { offlineChat } from "../offline/chat";
import fixtures from "../offline/fixtures.json";
import type { Bundle } from "../offline/types";
import type { Lang } from "../types";

const LANGS: Lang[] = ["en", "hi", "kn"];
const latin = (s: string) => s.match(/[A-Za-z]{2,}/g) ?? [];
const T = data.templates as Record<string, Record<Lang, string>>;
const APY = data.texts.find((x) => x.en.endsWith("(APY)"))!;
const KISAN = data.texts.find((x) => x.en.endsWith("(PM-KISAN)"))!;

describe("one language everywhere", () => {
  it("has every text in Hindi and Kannada without English words left in", () => {
    for (const r of data.texts) for (const l of ["hi", "kn"] as const) expect(latin(r[l]), r[l]).toEqual([]);
  });

  it("goes from any language to any other", () => {
    for (const from of LANGS) for (const to of LANGS) expect(tr(APY[from], to)).toBe(APY[to]);
    expect(tr("Something typed", "kn")).toBe("Something typed");
    expect(localize({ id: "apy", steps: [{ name: APY.kn, n: 3 }] }, "hi")).toEqual({ id: "apy", steps: [{ name: APY.hi, n: 3 }] });
  });

  it("writes every rule explanation the engine can give in Hindi and Kannada", () => {
    const seen = new Set<string>();
    for (const c of fixtures.engine as unknown as { decisions: { trace: { explanation: string }[] }[] }[])
      for (const d of c.decisions) for (const r of d.trace) seen.add(r.explanation);
    expect(seen.size).toBeGreaterThan(50);
    for (const s of seen) for (const l of ["hi", "kn"] as const) expect(latin(plainRule(s, l)), plainRule(s, l)).toEqual([]);
    expect(plainRule("Meets: Applicant is an Indian citizen (your is_indian_citizen: yes).")).toBe("Meets: Applicant is an Indian citizen (your answer: yes).");
  });

  it("writes document problems in the chosen language but keeps what the document says", () => {
    const s = sentence("Names do not match (similarity 0.42): aadhaar#0 has 'Ravi', bank_passbook#1 has 'Suma'.", "kn");
    expect(latin(s)).toEqual(["Ravi", "Suma"]);
    expect(s).toContain("ಆಧಾರ್ ಕಾರ್ಡ್ (1)");
    expect(latin(sentence("Required document not provided: Aadhaar card.", "hi"))).toEqual([]);
  });

  /** What the server writes, assembled from its own templates. */
  const serverReply = (l: Lang) => {
    const f = (k: string, v: Record<string, string> = {}) => Object.entries(v).reduce((s, [a, b]) => s.replace(`{${a}}`, b), T[k][l]);
    const doc = data.texts.find((x) => x.en === "Aadhaar card")!;
    const office = data.texts.find((x) => x.en.startsWith("Common Service"))!;
    return [
      `${T.eligible[l]}:\n- ${APY[l]}\n- ${KISAN[l]}`,
      `${T.needs_info[l]}: ${APY[l].match(/\(([^()]+)\)$/)![1]}, ${KISAN[l].match(/\(([^()]+)\)$/)![1]}`,
      f("ineligible_count", { n: "4" }),
      `${T.deadlines[l]}:\n- ${f("deadline_age", { scheme: APY[l], at: "41", years: "3" })}`,
      `${T.plan_header[l]}\n1. ${f("step_doc", { name: doc[l], office: office[l] })}\n2. ${f("step_apply", { name: APY[l] })} ${T.unverified[l]}`,
      `${T.ask_intro[l]}\n- ${(data.questions as Record<string, Record<Lang, string>>).age[l]}`,
      T.notice[l],
    ].join("\n\n");
  };
  it("rewrites the conversation so far, in every direction", () => {
    for (const from of LANGS) for (const to of LANGS) expect(localizeReply(serverReply(from), to)).toBe(serverReply(to));
  });
  it("rewrites replies made offline", () => {
    const kb = new OfflineKB(fixtures.bundle as unknown as Bundle);
    const reply = (l: Lang) => offlineChat(kb, null, "s", "hello there", { age: "forty two?" }, l, "").response.reply;
    expect(latin(localizeReply(reply("en"), "kn"))).toEqual([]);
    expect(localizeReply(reply("hi"), "kn")).toBe(localizeReply(reply("en"), "kn"));
  });
  it("leaves free text alone", () => {
    for (const s of ["You can apply for it at the bank.", "Note this: go early.", "1. Bring water"]) expect(localizeReply(s, "kn")).toBe(s);
  });

  it("shows a saved family in the new language without changing names people typed", () => {
    const f = { ...newFamily(STRINGS.me.en), messages: [{ role: "user" as const, content: "Yes" }, { role: "user" as const, content: "I am a farmer" }] };
    const kn = localizeFamily(f, "kn");
    expect([kn.label, ...kn.messages.map((m) => m.content)]).toEqual([STRINGS.me.kn, STRINGS.yes.kn, "I am a farmer"]);
    expect(localizeFamily({ ...f, label: "Lakshmi" }, "kn").label).toBe("Lakshmi");
    expect(trLabel("female", "hi")).toBe("महिला");
  });

  it("never shows a server's English error to Hindi or Kannada readers", () => {
    expect(latin(errorText("500: Internal Server Error", "kn"))).toEqual([]);
    expect(latin(errorText("429: slow down", "hi"))).toEqual([]);
    expect(errorText(STRINGS.offlinePlan.en, "kn")).toBe(STRINGS.offlinePlan.kn);
  });
});

describe("the app", () => {
  let user: { name: string; email: string } | null = null;
  let down = false;
  const calls: string[] = [];
  const answer = (path: string): unknown => {
    if (path === "/auth/me") return { user };
    if (path.startsWith("/auth/")) return { user: (user = { name: "Asha", email: "asha@example.com" }) };
    if (path === "/account/data") return { rev: 0, data: null };
    if (path === "/offline/bundle") return { version: "1", bundle: fixtures.bundle };
    if (path === "/chat")
      return { session_id: "s", reply: T.greeting.en, language: "en", profile: {}, held_documents: [], questions: [{ field: "age", question: "x", type: "int", choices: null }], results: null, near_misses: [], plan: null, preflight: null, notice: "" };
    return { schemes: [], documents: [], fields: [], llm_configured: false };
  };
  beforeEach(() => {
    localStorage.clear();
    user = null;
    down = false;
    calls.length = 0;
    window.location.hash = "";
    vi.stubGlobal("fetch", async (url: string) => {
      const path = String(url).replace(/^.*\/api/, "");
      calls.push(path);
      if (down) throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(answer(path)), { status: 200 });
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("is dark unless someone chooses light", () => {
    localStorage.setItem("sc-theme", JSON.stringify("light")); // written by older versions without asking
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it.each(["chat", "results", "explore", "plan", "documents", "fix", "scam", "letter", "household", "families", "me"])("asks for an account before #%s", async (view) => {
    window.location.hash = view;
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Create account" })).toBeInTheDocument();
    expect(document.querySelector(".tabs")).toBeNull();
    expect(calls).not.toContain("/chat");
  });

  it("opens the page that was asked for once signed up", async () => {
    window.location.hash = "scam";
    render(<App />);
    await screen.findByRole("heading", { name: "Create account" });
    type("Your name", "Asha");
    type("Email", "asha@example.com");
    type("Password", "long enough");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByPlaceholderText(STRINGS.scamPlaceholder.en)).toBeInTheDocument();
    expect(window.location.hash).toBe("#scam");
  });

  it("opens the example that was tapped, once, after signing up", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: STRINGS.exFarmer.en }));
    await screen.findByRole("heading", { name: "Create account" });
    type("Your name", "Asha");
    type("Email", "asha@example.com");
    type("Password", "long enough");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(window.location.hash).toBe("#results"));
    await waitFor(() => expect(calls).toContain("/chat"));
    const saved = JSON.parse(localStorage.getItem("sc-families")!) as { example?: string }[];
    expect(saved.filter((f) => f.example)).toHaveLength(1);
  });

  it("keeps working offline for someone who signed in before, and only for them", async () => {
    down = true;
    window.location.hash = "fix";
    const { unmount } = render(<App />);
    await screen.findByRole("heading", { name: "Create account" });
    unmount();
    localStorage.setItem("sc-account-base", JSON.stringify({ email: "asha@example.com", rev: 1, items: {} }));
    render(<App />);
    expect(await screen.findByRole("heading", { name: STRINGS.fixTitle.en })).toBeInTheDocument();
  });

  it("changes the conversation when a language is tapped, without asking the server again", async () => {
    user = { name: "Asha", email: "asha@example.com" };
    window.location.hash = "chat";
    localStorage.setItem("sc-families", JSON.stringify([{ ...newFamily("Me"), messages: [{ role: "user", content: "Yes" }, { role: "assistant", content: T.greeting.en }] }]));
    render(<App />);
    await screen.findByText(T.greeting.en);
    const before = calls.length;
    fireEvent.click(screen.getByRole("radio", { name: "ಕನ್ನಡ" }));
    await waitFor(() => expect(screen.getByText(T.greeting.kn)).toBeInTheDocument());
    expect(screen.getByText(STRINGS.yes.kn)).toBeInTheDocument();
    expect(calls.length).toBe(before);
  });
});
