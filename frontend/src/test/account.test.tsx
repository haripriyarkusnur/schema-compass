import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { contents, merge } from "../account";
import { AgeDial } from "../components/AgeDial";
import { AuthView } from "../components/AuthView";
import { Landing } from "../components/Landing";
import { EXAMPLES } from "../examples";
import { newFamily, type Family } from "../families";
import { lifeMap } from "../explore";
import { OfflineKB } from "../offline/engine";
import fixtures from "../offline/fixtures.json";
import type { Bundle } from "../offline/types";
import { makeBackup, readBackup } from "../share";

const kb = new OfflineKB(fixtures.bundle as unknown as Bundle);
const fam = (id: string, age?: number, label = id): Family => ({ ...newFamily(label), id, ...(age ? { pendingSync: { age } } : {}) });
const ages = (fs: Family[]) => fs.map((f) => [f.id, f.pendingSync?.age]);

describe("merging this device with the account", () => {
  const agreed = contents([fam("a", 30), fam("b", 40)]);

  it("takes whichever side changed", () => {
    expect(ages(merge([fam("a", 31), fam("b", 40)], agreed, [fam("a", 30), fam("b", 41)]))).toEqual([["a", 31], ["b", 41]]);
  });
  it("keeps both versions when both sides changed", () => {
    const out = merge([fam("a", 31)], contents([fam("a", 30)]), [fam("a", 32)]);
    expect(out.map((f) => [f.label, f.pendingSync?.age])).toEqual([["a", 31], ["a (2)", 32]]);
    expect(out[1].id).not.toBe("a");
  });
  it("follows deletions, but never deletes something changed since", () => {
    expect(ages(merge([fam("a", 30), fam("b", 40)], agreed, [fam("a", 30)]))).toEqual([["a", 30]]);
    expect(ages(merge([fam("a", 30), fam("b", 49)], agreed, [fam("a", 30)]))).toEqual([["a", 30], ["b", 49]]);
    expect(ages(merge([fam("a", 30)], agreed, [fam("a", 30), fam("b", 40)]))).toEqual([["a", 30]]);
  });
  it("adds a guest's answers, and drops an untouched empty profile", () => {
    expect(ages(merge([fam("g", 20)], {}, [fam("a", 30)]))).toEqual([["g", 20], ["a", 30]]);
    expect(ages(merge([fam("g")], {}, [fam("a", 30)]))).toEqual([["a", 30]]);
    expect(merge([fam("g")], {}, [])).toHaveLength(1);
  });
  it("round-trips unsent answers and ids, so opening the account is not a change", () => {
    const f = fam("a", 30);
    const back = readBackup(makeBackup([f]), kb, "en", true);
    expect(contents(back)).toEqual(contents([f]));
    expect(readBackup(makeBackup([f]), kb, "en")[0].id).not.toBe("a");
  });
});

describe("AuthView", () => {
  const props = () => ({ lang: "en" as const, kb: null, hasAnswers: false, onSignIn: vi.fn(async () => {}), onSignUp: vi.fn(async () => {}) });
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("points at the field to fix before sending anything", () => {
    const p = props();
    render(<AuthView mode="signup" {...p} />);
    const go = () => fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    go();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your name.");
    type("Your name", "Asha");
    type("Email", "asha@example.com");
    type("Password", "short");
    go();
    expect(screen.getByRole("alert")).toHaveTextContent("at least 8 characters");
    expect(screen.getByLabelText("Password")).toHaveFocus();
    expect(p.onSignUp).not.toHaveBeenCalled();
  });

  it("signs up, and explains a refused sign in", async () => {
    const p = props();
    const { unmount } = render(<AuthView mode="signup" {...p} />);
    type("Your name", "Asha");
    type("Email", "asha@example.com");
    type("Password", "long enough");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(p.onSignUp).toHaveBeenCalledWith("Asha", "asha@example.com", "long enough");
    unmount();
    const q = { ...props(), onSignIn: vi.fn(async () => Promise.reject(new Error("401: no"))) };
    render(<AuthView mode="signin" {...q} />);
    type("Email", "asha@example.com");
    type("Password", "x");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("email or password is wrong");
  });
});

describe("landing page", () => {
  it("counts the schemes the rules leave open at the chosen age", () => {
    render(<AgeDial kb={kb} lang="en" />);
    const rows = lifeMap(kb, {});
    for (const age of [5, 38, 72]) {
      fireEvent.change(screen.getByRole("slider", { name: /Your age/ }), { target: { value: String(age) } });
      const n = rows.filter((r) => r.byAge[age] !== "ineligible").length;
      expect(screen.getByText(new RegExp(`^${n} of \\d+ schemes are open`))).toBeInTheDocument();
    }
  });
  it("starts an example, and still works before the rules have loaded", () => {
    const onExample = vi.fn();
    render(<Landing lang="en" kb={null} signedIn={false} onExample={onExample} />);
    fireEvent.click(screen.getByRole("button", { name: /farmer/ }));
    expect(onExample).toHaveBeenCalledWith(EXAMPLES[0]);
    expect(screen.getByText(/not a government website/)).toBeInTheDocument();
  });
});
