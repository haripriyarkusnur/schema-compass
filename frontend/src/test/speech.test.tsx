import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReadAloud } from "../components/ReadAloud";
import { pickVoice, speakable } from "../speech";

const voice = (lang: string, name = lang) => ({ lang, name }) as SpeechSynthesisVoice;

describe("speech helpers", () => {
  it("prefers the Indian regional voice, then any voice of the language, else none", () => {
    const vs = [voice("en-US"), voice("en-IN"), voice("hi_IN")];
    expect(pickVoice(vs, "en")?.lang).toBe("en-IN");
    expect(pickVoice(vs, "hi")?.lang).toBe("hi_IN");
    expect(pickVoice([voice("en-GB")], "en")?.lang).toBe("en-GB");
    expect(pickVoice(vs, "kn")).toBeNull(); // no Kannada voice: no button
  });

  it("drops list markers and adds pauses between lines", () => {
    expect(speakable("You appear eligible for:\n- APY\n- SSY\n\n1. Get Aadhaar")).toBe(
      "You appear eligible for: APY. SSY. Get Aadhaar.",
    );
  });
});

describe("ReadAloud", () => {
  const spoken: string[] = [];
  beforeEach(() => {
    spoken.length = 0;
    class Utterance {
      text: string;
      voice: unknown = null;
      lang = "";
      rate = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    let last: Utterance | null = null;
    Object.assign(window, {
      SpeechSynthesisUtterance: Utterance,
      speechSynthesis: {
        getVoices: () => [voice("en-IN"), voice("hi-IN")],
        speak: (u: Utterance) => {
          last = u;
          spoken.push(u.text);
        },
        cancel: () => last?.onend?.(),
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    });
  });
  afterEach(() => {
    // @ts-expect-error test cleanup
    delete window.speechSynthesis;
  });

  it("reads the text, toggles to stop, and hides without a voice", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ReadAloud text={"- APY\n- SSY"} lang="hi" />);
    const btn = screen.getByRole("button", { name: "पढ़कर सुनाएँ" });
    await user.click(btn);
    expect(spoken).toEqual(["APY. SSY."]);
    expect(screen.getByRole("button", { name: "पढ़ना रोकें" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "पढ़ना रोकें" }));
    expect(screen.getByRole("button", { name: "पढ़कर सुनाएँ" })).toHaveAttribute("aria-pressed", "false");
    unmount();
    act(() => {
      render(<ReadAloud text="ಪಠ್ಯ" lang="kn" />);
    });
    expect(screen.queryByRole("button")).toBeNull();
  });
});
