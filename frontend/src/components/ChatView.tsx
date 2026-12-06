import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import type { FieldQuestion, Lang } from "../types";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

function QuestionInput({
  q,
  lang,
  onAnswer,
  disabled,
}: {
  q: FieldQuestion;
  lang: Lang;
  onAnswer: (field: string, value: unknown) => void;
  disabled: boolean;
}) {
  const [value, setValue] = useState("");
  const id = `q-${q.field}`;
  if (q.type === "bool") {
    return (
      <fieldset className="question" disabled={disabled}>
        <legend>{q.question}</legend>
        <button onClick={() => onAnswer(q.field, true)}>{t("yes", lang)}</button>
        <button onClick={() => onAnswer(q.field, false)}>{t("no", lang)}</button>
      </fieldset>
    );
  }
  if (q.type === "enum" && q.choices) {
    return (
      <fieldset className="question" disabled={disabled}>
        <legend>{q.question}</legend>
        {q.choices.map((c) => (
          <button key={c} onClick={() => onAnswer(q.field, c)}>
            {c}
          </button>
        ))}
      </fieldset>
    );
  }
  const numeric = q.type === "int" || q.type === "float";
  return (
    <form
      className="question"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onAnswer(q.field, numeric ? Number(value) : value.trim());
      }}
    >
      <label htmlFor={id}>{q.question}</label>
      <div className="row">
        <input
          id={id}
          inputMode={numeric ? "numeric" : "text"}
          type={numeric ? "number" : "text"}
          min={numeric ? 0 : undefined}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={disabled}
        />
        <button type="submit" disabled={disabled || !value.trim()}>
          {t("answer", lang)}
        </button>
      </div>
    </form>
  );
}

export function ChatView({
  messages,
  questions,
  lang,
  busy,
  onSend,
  onAnswer,
}: {
  messages: ChatMessage[];
  questions: FieldQuestion[];
  lang: Lang;
  busy: boolean;
  onSend: (text: string) => void;
  onAnswer: (field: string, value: unknown) => void;
}) {
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Block body on purpose: newer browsers return a Promise from scrollIntoView,
    // and an effect must not return anything but a cleanup function.
    endRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages.length]);

  return (
    <div className="chat">
      <div className="log" role="log" aria-live="polite" aria-relevant="additions">
        {messages.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.content}
          </div>
        ))}
        {busy && <div className="bubble assistant pending">{t("loading", lang)}</div>}
        <div ref={endRef} />
      </div>
      {questions.length > 0 && (
        <div className="questions">
          {questions.map((q) => (
            <QuestionInput key={q.field} q={q} lang={lang} onAnswer={onAnswer} disabled={busy} />
          ))}
        </div>
      )}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onSend(text.trim());
          setText("");
        }}
      >
        <label htmlFor="chat-input" className="visually-hidden">
          {t("typeMessage", lang)}
        </label>
        <textarea
          id="chat-input"
          rows={2}
          value={text}
          placeholder={t("typeMessage", lang)}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              (e.currentTarget.form as HTMLFormElement).requestSubmit();
            }
          }}
          disabled={busy}
        />
        <button type="submit" className="primary" disabled={busy || !text.trim()}>
          {t("send", lang)}
        </button>
      </form>
    </div>
  );
}
