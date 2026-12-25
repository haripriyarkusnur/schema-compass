import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { errorText, localize } from "../dataText";
import { t, type StringKey } from "../i18n";
import type { Diagnosis, DiagnosisMatch, Lang, SchemeSummary } from "../types";
import { IconAlert, IconFile, IconHelp, IconInfo, IconPin, IconShield, IconTool } from "./icons";
import { ReadAloud } from "./ReadAloud";
import { VerifiedBadge } from "./VerifiedBadge";

// Portals and banks show these in English, so that is what gets checked; the button says
// what it means in the reader's language.
const EXAMPLES: Record<Lang, string>[] = [
  { en: "Payment failed: Aadhaar not seeded", hi: "आधार बैंक खाते से नहीं जुड़ा", kn: "ಆಧಾರ್ ಬ್ಯಾಂಕ್ ಖಾತೆಗೆ ಜೋಡಣೆಯಾಗಿಲ್ಲ" },
  { en: "eKYC Status: No", hi: "ई-केवाईसी पूरा नहीं", kn: "ಇ-ಕೆವೈಸಿ ಪೂರ್ಣವಾಗಿಲ್ಲ" },
  { en: "Credit failed: account dormant", hi: "बैंक खाता निष्क्रिय", kn: "ಬ್ಯಾಂಕ್ ಖಾತೆ ನಿಷ್ಕ್ರಿಯ" },
  { en: "Name as per Aadhaar mismatch", hi: "नाम आधार से मेल नहीं खाता", kn: "ಹೆಸರು ಆಧಾರ್‌ಗೆ ಹೊಂದುತ್ತಿಲ್ಲ" },
  { en: "Land Seeding: NO", hi: "ज़मीन का रिकॉर्ड नहीं जुड़ा", kn: "ಭೂ ದಾಖಲೆ ಜೋಡಣೆಯಾಗಿಲ್ಲ" },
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

  const asked = useRef("");
  const run = async (text = message) => {
    if (!text.trim()) return;
    asked.current = text;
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

  // The advice is written on the server: fetch it again when the language changes.
  const first = useRef(lang);
  useEffect(() => {
    if (first.current === lang) return;
    first.current = lang;
    if (result) void run(asked.current);
  }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps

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
            {localize(schemes, lang).map((s) => (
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
              key={ex.en}
              type="button"
              className="chip chip-sm"
              onClick={() => {
                setMessage(ex.en);
                void run(ex.en);
              }}
            >
              {ex[lang]}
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
          <IconAlert size={18} /> {errorText(error, lang)}
        </p>
      )}
      {result && <DiagnosisResult diagnosis={localize(result, lang)} lang={lang} />}

      <p className="safety">
        <IconShield size={16} /> {t("safetyTip", lang)}
      </p>
      <p className="footnote">
        <IconInfo size={14} /> {t("notice", lang)}
      </p>
    </div>
  );
}
