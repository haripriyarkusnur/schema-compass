import { useState, type ReactNode } from "react";
import { api } from "../api";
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
  const [asked, setAsked] = useState<string | null>(null);
  const [answer, setAnswer] = useState<SourceAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // `shown` is what the person sees; `question` is what is searched (chips search in
  // English because the source index is English; typed questions are translated server-side).
  const ask = async (question: string, shown = question) => {
    if (!question.trim()) return;
    setBusy(true);
    setError(null);
    setAsked(shown);
    setAnswer(null);
    try {
      setAnswer((await api.ask(schemeId, question.trim(), lang)).answer);
      setQ("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ai-box ask-box" aria-label={t("askSources", lang)}>
      <h4>
        <IconBook size={16} /> {t("askSources", lang)}
      </h4>
      <p className="ai-hint">{t("askHint", lang)}</p>
      <div className="suggest">
        {SUGGESTIONS.map((k) => (
          <button key={k} className="suggest-chip" disabled={busy} onClick={() => void ask(t(k, "en"), t(k, lang))}>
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
      {asked && (busy || answer || error) && <p className="ai-question">“{asked}”</p>}
      {busy && <div className="shimmer" aria-label={t("loading", lang)} />}
      {error && (
        <p className="alert alert-error" role="alert">
          <IconAlert size={16} /> {error}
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
            <span>{p.text}</span>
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
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await api.explainPlain(decision.scheme_id, profile, held, lang));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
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
          <IconAlert size={16} /> {error}
        </p>
      )}
      {result && <PlainView result={result} lang={lang} />}
    </section>
  );
}
