import { useEffect, useState } from "react";
import { api } from "../api";
import { t, type StringKey } from "../i18n";
import type { Diagnosis, DiagnosisMatch, Lang, SchemeSummary } from "../types";
import { IconAlert, IconFile, IconHelp, IconInfo, IconPin, IconShield, IconTool } from "./icons";
import { ReadAloud } from "./ReadAloud";
import { VerifiedBadge } from "./VerifiedBadge";

const EXAMPLES = [
  "Payment failed: Aadhaar not seeded",
  "eKYC Status: No",
  "Credit failed: account dormant",
  "Name as per Aadhaar mismatch",
  "Land Seeding: NO",
];

function Cause({ m, lang, primary }: { m: DiagnosisMatch; lang: Lang; primary: boolean }) {
  return (
    <article className={`cause card ${primary ? "primary" : ""}`}>
      <header className="cause-head">
        <span className={`cause-icon stage-${m.stage}`} aria-hidden="true">
          <IconTool size={20} />
        </span>
        <div className="cause-title">
          <span className="pill pill-muted">{t(`stage_${m.stage}` as StringKey, lang)}</span>
          <h3>{m.title}</h3>
        </div>
        <VerifiedBadge verified={m.verified} lang={lang} />
        <ReadAloud
          lang={lang}
          text={[m.title, m.explanation, t("whatToDo", lang), ...m.fix_steps.map((s) => `${s.order}: ${s.text}${s.office ? ` (${s.office})` : ""}`)].join("\n")}
        />
      </header>
      <p className="cause-why">{m.explanation}</p>
      <h4 className="trace-title">{t("whatToDo", lang)}</h4>
      <ol className="fix-steps">
        {m.fix_steps.map((s) => (
          <li key={s.order}>
            <span className="step-num" aria-hidden="true">
              {s.order}
            </span>
            <div>
              <p>{s.text}</p>
              {(s.office || s.document) && (
                <p className="fix-meta">
                  {s.office && (
                    <span>
                      <IconPin size={14} />{" "}
                      {s.office_url ? (
                        <a href={s.office_url} target="_blank" rel="noopener noreferrer">
                          {s.office}
                        </a>
                      ) : (
                        s.office
                      )}
                    </span>
                  )}
                  {s.document && (
                    <span>
                      <IconFile size={14} /> {t("bring", lang)}: {s.document}
                    </span>
                  )}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="matched">
        {t("matchedOn", lang)}: {m.matched_phrases.map((p) => `“${p}”`).join(", ")}
      </p>
    </article>
  );
}

export function DiagnosisResult({ diagnosis, lang }: { diagnosis: Diagnosis; lang: Lang }) {
  if (!diagnosis.recognized)
    return (
      <section className="diagnosis" aria-live="polite">
        <div className="verdict unknown">
          <span className="verdict-icon" aria-hidden="true">
            <IconHelp size={22} />
          </span>
          <div>
            <p>{t("notRecognized", lang)}</p>
            <small>{t("notRecognizedHelp", lang)}</small>
          </div>
        </div>
      </section>
    );
  const [first, ...rest] = diagnosis.matches;
  return (
    <section className="diagnosis" aria-live="polite">
      <Cause m={first} lang={lang} primary />
      {rest.length > 0 && (
        <>
          <h3 className="also">{t("alsoPossible", lang)}</h3>
          {rest.map((m) => (
            <Cause key={m.cause_id} m={m} lang={lang} primary={false} />
          ))}
        </>
      )}
    </section>
  );
}

export function FixView({ lang, defaultScheme }: { lang: Lang; defaultScheme?: string }) {
  const [schemes, setSchemes] = useState<SchemeSummary[]>([]);
  const [scheme, setScheme] = useState(defaultScheme ?? "");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<Diagnosis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .schemes()
      .then((r) => setSchemes(r.schemes))
      .catch(() => setSchemes([]));
  }, []);

  const run = async (text = message) => {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      setResult((await api.diagnose(text.trim(), lang, scheme || undefined)).diagnosis);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fix">
      <div className="hero-card">
        <div className="hero-icon">
          <IconTool size={26} />
        </div>
        <div className="hero-text">
          <h2>{t("fixTitle", lang)}</h2>
          <p>{t("fixHint", lang)}</p>
        </div>
      </div>

      <form
        className="card fix-form"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <label className="fix-field">
          <span>{t("fixScheme", lang)}</span>
          <select value={scheme} onChange={(e) => setScheme(e.target.value)}>
            <option value="">{t("anyScheme", lang)}</option>
            {schemes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="fix-field">
          <span>{t("fixMessage", lang)}</span>
          <textarea
            rows={3}
            value={message}
            placeholder={t("fixPlaceholder", lang)}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={2000}
          />
        </label>
        <div className="examples">
          <span>{t("examples", lang)}:</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              className="chip chip-sm"
              onClick={() => {
                setMessage(ex);
                void run(ex);
              }}
            >
              {ex}
            </button>
          ))}
        </div>
        <div className="actions">
          <button type="submit" className="primary" disabled={busy || !message.trim()}>
            <IconTool size={18} /> {busy ? t("loading", lang) : t("diagnose", lang)}
          </button>
        </div>
      </form>

      {error && (
        <p className="alert alert-error" role="alert">
          <IconAlert size={18} /> {error}
        </p>
      )}
      {result && <DiagnosisResult diagnosis={result} lang={lang} />}

      <p className="safety">
        <IconShield size={16} /> {t("safetyTip", lang)}
      </p>
      <p className="footnote">
        <IconInfo size={14} /> {t("notice", lang)}
      </p>
    </div>
  );
}
