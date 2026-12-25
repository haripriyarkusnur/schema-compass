import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { trLabel } from "../dataText";
import { t } from "../i18n";
import type { FieldQuestion, Lang, Results } from "../types";
import { IconCheck, IconCompass, IconHelp, IconSend, IconX } from "./icons";
import { ReadAloud } from "./ReadAloud";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** Render the assistant's plain-text reply: "- " lines become lists, "Heading:" lines become bold. */
export function FormattedReply({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <>
      {blocks.map((block, i) => {
        const lines = block.split("\n");
        const items = lines.filter((l) => /^\s*(-|\d+\.)\s+/.test(l));
        const head = lines.filter((l) => !/^\s*(-|\d+\.)\s+/.test(l));
        return (
          <div key={i} className="reply-block">
            {head.map((h, j) =>
              h.trim().endsWith(":") && items.length ? (
                <p key={j} className="reply-head">
                  {h}
                </p>
              ) : (
                <p key={j}>{h}</p>
              ),
            )}
            {items.length > 0 && (
              <ul className="reply-list">
                {items.map((it, j) => (
                  <li key={j}>{it.replace(/^\s*(-|\d+\.)\s+/, "")}</li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </>
  );
}

export function QuestionCard({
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
        <ReadAloud text={q.question} lang={lang} className="q-read" />
        <div className="chips">
          <button className="chip chip-yes" onClick={() => onAnswer(q.field, true)}>
            <IconCheck size={16} strokeWidth={3} /> {t("yes", lang)}
          </button>
          <button className="chip chip-no" onClick={() => onAnswer(q.field, false)}>
            <IconX size={16} strokeWidth={3} /> {t("no", lang)}
          </button>
        </div>
      </fieldset>
    );
  }
  if (q.type === "enum" && q.choices) {
    return (
      <fieldset className="question" disabled={disabled}>
        <legend>{q.question}</legend>
        <ReadAloud text={q.question} lang={lang} className="q-read" />
        <div className="chips">
          {q.choices.map((c) => (
            <button key={c} className="chip" onClick={() => onAnswer(q.field, c)}>
              {trLabel(c, lang)}
            </button>
          ))}
        </div>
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
      <label htmlFor={id} className="legend">
        {q.question}
      </label>
      <ReadAloud text={q.question} lang={lang} className="q-read" />
      <div className="inline-input">
        <input
          id={id}
          inputMode={numeric ? "numeric" : "text"}
          type={numeric ? "number" : "text"}
          min={numeric ? 0 : undefined}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={disabled}
        />
        <button type="submit" className="primary" disabled={disabled || !value.trim()}>
          {t("answer", lang)}
        </button>
      </div>
    </form>
  );
}

function ResultsStrip({ results, lang, onOpen }: { results: Results; lang: Lang; onOpen: () => void }) {
  return (
    <button className="results-strip" onClick={onOpen}>
      <span className="rs-item rs-eligible">
        <strong>{results.eligible.length}</strong> {t("eligible", lang)}
      </span>
      <span className="rs-item rs-needs_info">
        <strong>{results.needs_info.length}</strong> {t("needs_info", lang)}
      </span>
      <span className="rs-item rs-ineligible">
        <strong>{results.ineligible.length}</strong> {t("ineligible", lang)}
      </span>
      <span className="rs-cta">{t("seeResults", lang)} →</span>
    </button>
  );
}

export function ChatView({
  messages,
  questions,
  lang,
  busy,
  onSend,
  onAnswer,
  results = null,
  onOpenResults,
  notice,
  extra,
  welcome,
}: {
  messages: ChatMessage[];
  questions: FieldQuestion[];
  lang: Lang;
  busy: boolean;
  onSend: (text: string) => void;
  onAnswer: (field: string, value: unknown) => void;
  results?: Results | null;
  onOpenResults?: () => void;
  notice?: string;
  extra?: ReactNode; // e.g. the AI "here is what I understood" card
  welcome?: ReactNode; // shown until the person has said anything
}) {
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  // Only the greeting so far: stay at the top, so the welcome banner is what people see first.
  const fresh = messages.length <= 1 && messages.every((m) => m.role === "assistant");
  useEffect(() => {
    if (fresh) return;
    // Block body on purpose: newer browsers return a Promise from scrollIntoView,
    // and an effect must not return anything but a cleanup function.
    endRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [messages.length, questions.length, busy, !!extra, fresh]);

  const strip = (s: string) => (notice && s.trim().endsWith(notice) ? s.trim().slice(0, -notice.length).trim() : s);

  return (
    <div className="chat">
      <div className="log" role="log" aria-live="polite" aria-relevant="additions">
        {!messages.some((m) => m.role === "user") && welcome}
        {/* the welcome screen already greets, and the questions follow it */}
        {!(fresh && welcome) && messages.map((m, i) => (
          <Fragment key={i}>
            {m.role === "assistant" ? (
              <div className="msg msg-assistant">
                <span className="avatar" aria-hidden="true">
                  <IconCompass size={18} />
                </span>
                <div className="bubble assistant">
                  <span className="who">
                    {t("assistantName", lang)}
                    <ReadAloud text={strip(m.content)} lang={lang} />
                  </span>
                  <FormattedReply text={strip(m.content)} />
                </div>
              </div>
            ) : (
              <div className="msg msg-user">
                <div className="bubble user">{m.content}</div>
              </div>
            )}
          </Fragment>
        ))}
        {busy && (
          <div className="msg msg-assistant">
            <span className="avatar" aria-hidden="true">
              <IconCompass size={18} />
            </span>
            <div className="bubble assistant typing" aria-label={t("loading", lang)}>
              <span />
              <span />
              <span />
            </div>
          </div>
        )}
        {!busy && results && (results.eligible.length > 0 || results.ineligible.length > 0) && onOpenResults && (
          <ResultsStrip results={results} lang={lang} onOpen={onOpenResults} />
        )}
        {!busy && extra}
        {!busy && !extra && questions.length > 0 && (
          <div className="questions">
            <p className="questions-title">
              <IconHelp size={16} /> {t("askTitle", lang)}
            </p>
            {questions.map((q) => (
              <QuestionCard key={q.field} q={q} lang={lang} onAnswer={onAnswer} disabled={busy} />
            ))}
          </div>
        )}
        <div ref={endRef} />
      </div>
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
          rows={1}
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
        <button type="submit" className="send" disabled={busy || !text.trim()} aria-label={t("send", lang)}>
          <IconSend size={20} />
        </button>
      </form>
    </div>
  );
}
