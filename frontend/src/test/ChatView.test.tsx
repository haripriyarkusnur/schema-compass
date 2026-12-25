import { render, screen } from "@testing-library/react";
import { ChatView } from "../components/ChatView";

describe("ChatView", () => {
  it("does not crash when scrollIntoView returns a Promise (current Chrome)", () => {
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as unknown as typeof original;
    try {
      const props = { questions: [], lang: "en" as const, busy: false, onSend: vi.fn(), onAnswer: vi.fn() };
      const { rerender, unmount } = render(<ChatView {...props} messages={[{ role: "assistant", content: "Hello" }]} />);
      rerender(<ChatView {...props} messages={[{ role: "assistant", content: "Hello" }, { role: "user", content: "Hi" }]} />);
      expect(screen.getByText("Hi")).toBeInTheDocument();
      expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1); // not for the greeting alone
      unmount(); // runs effect cleanups: would throw "destroy is not a function" before the fix
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});
