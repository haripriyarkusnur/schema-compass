import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AIConfirm } from "../components/AIConfirm";
import { AnswerView, PlainView, withCitations } from "../components/SchemeAI";
import type { SourceAnswer } from "../types";

const cite = { index: 1, url: "https://pmkisan.gov.in/guide.pdf", section: "page 3", snippet: "Pensioners with Rs.10,000 or more are excluded" };

describe("AIConfirm", () => {
  it("shows each value with the user's words and sends only the ticked ones", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <AIConfirm
        lang="en"
        onReject={() => {}}
        onConfirm={onConfirm}
        proposals={[
          { field: "age", value: 36, evidence: "I'm 36", question: "How old are you?", type: "int" },
          { field: "owns_cultivable_land", value: true, evidence: "own farm land", question: "Own land?", type: "bool" },
        ]}
      />,
    );
    expect(screen.getByText(/you said: “I'm 36”/)).toBeInTheDocument();
    expect(screen.getByText("Yes")).toBeInTheDocument();
    await user.click(screen.getAllByRole("checkbox")[1]);
    await user.click(screen.getByRole("button", { name: /Yes, use these/ }));
    expect(onConfirm).toHaveBeenCalledWith({ age: 36 });
  });

  it("cannot confirm with nothing ticked", async () => {
    const user = userEvent.setup();
    render(
      <AIConfirm lang="en" onReject={() => {}} onConfirm={() => {}}
        proposals={[{ field: "age", value: 36, evidence: "36", question: "Age?", type: "int" }]} />,
    );
    await user.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("button", { name: /Yes, use these/ })).toBeDisabled();
  });
});

describe("answers from official sources", () => {
  const base: SourceAnswer = { answered: true, answer: "Pensioners are excluded [1].", citations: [cite], mode: "llm", refusal_reason: null };

  it("shows the answer with citation markers and links to the sources", () => {
    render(<AnswerView answer={base} lang="en" />);
    expect(screen.getByRole("link", { name: /pmkisan.gov.in/ })).toHaveAttribute("href", cite.url);
    expect(document.querySelector(".ai-answer-text sup.cite")).toHaveTextContent("1");
  });

  it("shows the passages themselves when no model is configured", () => {
    render(<AnswerView answer={{ ...base, mode: "extractive" }} lang="en" />);
    expect(screen.getByText("From the official documents")).toBeInTheDocument();
    expect(screen.getByText(/Pensioners with Rs.10,000/)).toBeInTheDocument();
  });

  it("says plainly when the sources do not answer", () => {
    render(<AnswerView answer={{ ...base, answered: false, mode: "refused", citations: [] }} lang="hi" />);
    expect(screen.getByRole("status")).toHaveTextContent("अंदाज़ा नहीं");
  });

  it("splits citation markers", () => {
    expect(withCitations("a [1] b [2]")).toHaveLength(5);
  });
});

describe("plain explanation", () => {
  it("shows the simple text and says the result comes from the rules", () => {
    render(
      <PlainView lang="en" result={{ scheme_id: "apy", status: "eligible", model: "m", ok: true, summary: "You can join APY.",
        points: [{ rule_id: "age", outcome: "pass", text: "You are 36, under 40.", ai: true }], next_step: "Visit your bank." }} />,
    );
    expect(screen.getByText("You can join APY.")).toBeInTheDocument();
    expect(screen.getByText(/Visit your bank/)).toBeInTheDocument();
    expect(screen.getByText(/comes from the rules, not from the AI/)).toBeInTheDocument();
  });

  it("shows nothing from the AI when it disagreed with the rules", () => {
    render(<PlainView lang="en" result={{ scheme_id: "apy", status: "eligible", model: "m", ok: false, reason: "verdict_mismatch" }} />);
    expect(screen.getByRole("status")).toHaveTextContent(/did not match the rules/);
  });
});
