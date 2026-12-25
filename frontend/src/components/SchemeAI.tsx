import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../api";
import { errorText } from "../dataText";
import { plainRule } from "../names";
import { t, type StringKey } from "../i18n";
import type { Citation, Decision, Lang, PlainResult, SourceAnswer } from "../types";
import { IconAlert, IconBook, IconCheck, IconHelp, IconLink, IconSend, IconSparkle, IconX } from "./icons";
import { ReadAloud } from "./ReadAloud";

const SUGGESTIONS: StringKey[] = ["askQ1", "askQ2", "askQ3", "askQ4"];

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Run `fn` when the language changes, but not when the component first appears. */
function useOnLanguageChange(lang: Lang, fn: () => void) {
  const shownIn = useRef(lang);
  useEffect(() => {
    if (shownIn.current === lang) return;
    shownIn.current = lang;
    fn();
  }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** "text [1] more [2]" -> text with small citation markers. */
export function withCitations(text: string): ReactNode[] {
  return text.split(/(\[\d+\])/g).map((part, i) =>
    /^\[\d+\]$/.test(part) ? (
      <sup key={i} className="cite">
        {part.slice(1, -1)}
      </sup>
    ) : (
      part
    ),
  );
}

function Sources({ citations, lang, quotes }: { citations: Citation[]; lang: Lang; quotes: boolean }) {
  return (
    <ol className="src-list" aria-label={t("askSourcesLabel", lang)}>
      {citations.map((c) => (
        <li key={c.index}>
          <span className="cite">{c.index}</span>
          <div>
            <a href={c.url} target="_blank" rel="noopener noreferrer">
              <IconLink size={12} /> {host(c.url)}
            </a>
            <span className="src-section"> · {c.section}</span>
            {quotes && <blockquote>{c.snippet}…</blockquote>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function AnswerView({ answer, lang }: { answer: SourceAnswer; lang: Lang }) {
  if (!answer.answered)
    return (
      <div className="ai-answer refused" role="status">
        <IconHelp size={18} />
        <p>{t("askRefused", lang)}</p>
      </div>
    );
  if (answer.mode === "extractive")
    return (
      <div className="ai-answer">
        <p className="ai-answer-head">
          <IconBook size={16} /> {t("askPassages", lang)}
        </p>
        <Sources citations={answer.citations} lang={lang} quotes />
      </div>
    );
  return (
    <div className="ai-answer">
      <div className="ai-answer-text">
        <p>{withCitations(answer.answer)}</p>
        <ReadAloud text={answer.answer.replace(/\[\d+\]/g, "")} lang={lang} />
      </div>
      <p className="ai-answer-head">{t("askSourcesLabel", lang)}</p>
      <Sources citations={answer.citations} lang={lang} quotes={false} />
    </div>
  );
}

/** Ask a question about one scheme; answered only from official documents (RAG). */
export function AskSources({ schemeId, lang }: { schemeId: string; lang: Lang }) {
  const [q, setQ] = useState("");
  const turn = useRef(0);
  // a suggested question is kept by key, so it changes language too
  const [asked, setAsked] = useState<{ q: string; chip?: StringKey } | null>(null);
  const [answer, setAnswer] = useState<SourceAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // `shown` is what the person sees; `question` is what is searched (chips search in
  // English because the source index is English; typed questions are translated server-side).
  const ask = async (question: string, chip?: StringKey) => {
    if (!question.trim()) return;
    const mine = ++turn.current;
    setBusy(true);
    setError(null);
    setAsked({ q: question.trim(), chip });
    setAnswer(null);
    try {
      const r = await api.ask(schemeId, question.trim(), lang);
      if (mine !== turn.current) return; // asked again since, e.g. in another language
      setAnswer(r.answer);
      setQ("");
    } catch (e) {
      if (mine === turn.current) setError((e as Error).message);
    } finally {
      if (mine === turn.current) setBusy(false);
    }
  };
  useOnLanguageChange(lang, () => asked && void ask(asked.q, asked.chip));

  return (
    <section className="ai-box ask-box" aria-label={t("askSources", lang)}>
      <h4>
        <IconBook size={16} /> {t("askSources", lang)}
      </h4>
      <p className="ai-hint">{t("askHint", lang)}</p>
      <div className="suggest">
        {SUGGESTIONS.map((k) => (
          <button key={k} className="suggest-chip" disabled={busy} onClick={() => void ask(t(k, "en"), k)}>
            {t(k, lang)}
          </button>
        ))}
      </div>
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(q);
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("askPlaceholder", lang)}
          aria-label={t("askPlaceholder", lang)}
          maxLength={500}
          disabled={busy}
        />
        <button type="submit" className="primary" disabled={busy || q.trim().length < 2} aria-label={t("askBtn", lang)}>
          <IconSend size={16} />
        </button>
      </form>
      {asked && (busy || answer || error) && <p className="ai-question">“{asked.chip ? t(asked.chip, lang) : asked.q}”</p>}
      {busy && <div className="shimmer" aria-label={t("loading", lang)} />}
      {error && (
        <p className="alert alert-error" role="alert">
          <IconAlert size={16} /> {errorText(error, lang)}
        </p>
      )}
      {answer && <AnswerView answer={answer} lang={lang} />}
    </section>
  );
}

export function PlainView({ result, lang }: { result: PlainResult; lang: Lang }) {
  if (!result.ok)
    return (
      <div className="ai-answer refused" role="status">
        <IconAlert size={18} />
        <p>{t("aiMismatch", lang)}</p>
      </div>
    );
  const spoken = [result.summary, ...(result.points ?? []).map((p) => p.text), result.next_step].filter(Boolean).join(" ");
  return (
    <div className="ai-answer plain">
      <div className="ai-answer-text">
        <p className="plain-summary">{result.summary}</p>
        <ReadAloud text={spoken} lang={lang} />
      </div>
      <ul className="plain-points">
        {(result.points ?? []).map((p) => (
          <li key={p.rule_id} className={`pp-${p.outcome}`}>
            <span className="pp-dot" aria-hidden="true">
              {p.outcome === "pass" ? <IconCheck size={13} strokeWidth={3} /> : p.outcome === "fail" ? <IconX size={13} strokeWidth={3} /> : <IconHelp size={13} />}
            </span>
            <span>{plainRule(p.text, lang)}</span>
          </li>
        ))}
      </ul>
      {result.next_step && (
        <p className="plain-next">
          <strong>{t("aiNextStep", lang)}:</strong> {result.next_step}
        </p>
      )}
      <p className="ai-foot">
        <IconSparkle size={13} /> {t("aiExplainNote", lang)}
      </p>
    </div>
  );
}

/** The engine's decision rewritten simply by AI (only when a model is configured). */
export function ExplainSimply({
  decision,
  profile,
  held,
  lang,
}: {
  decision: Decision;
  profile: Record<string, unknown>;
  held: string[];
  lang: Lang;
}) {
  const [result, setResult] = useState<PlainResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  const run = async () => {
    const mine = ++turn.current;
    setBusy(true);
    setError(null);
    try {
      const r = await api.explainPlain(decision.scheme_id, profile, held, lang);
      if (mine === turn.current) setResult(r);
    } catch (e) {
      if (mine === turn.current) setError((e as Error).message);
    } finally {
      if (mine === turn.current) setBusy(false);
    }
  };
  // Written by the AI in one language: ask again, and don't leave the old text up meanwhile.
  useOnLanguageChange(lang, () => {
    if (!result && !busy) return;
    setResult(null);
    void run();
  });
  return (
    <section className="ai-box explain-box">
      {!result && (
        <button className="ai-btn" onClick={() => void run()} disabled={busy}>
          <IconSparkle size={16} /> {busy ? t("aiExplaining", lang) : t("aiExplain", lang)}
          <span className="ai-tag">{t("aiBadge", lang)}</span>
        </button>
      )}
      {busy && <div className="shimmer" />}
      {error && (
        <p className="alert alert-error" role="alert">
          <IconAlert size={16} /> {errorText(error, lang)}
        </p>
      )}
      {result && <PlainView result={result} lang={lang} />}
    </section>
  );
}
