import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { errorText } from "../dataText";
import { t, type StringKey } from "../i18n";
import { checkMessage, type ScamCheck } from "../offline/scam";
import type { Bundle } from "../offline/types";
import type { Lang } from "../types";
import { IconAlert, IconCheck, IconInfo, IconLink, IconMail, IconPhone, IconShield } from "./icons";
import { ReadAloud } from "./ReadAloud";

const EXAMPLES: Record<Lang, string[]> = {
  en: [
    "Your PM-KISAN money is stuck. Share the OTP to release it.",
    "Pay Rs 99 registration fee to get your Sukanya scheme form approved: bit.ly/sy-form",
    "PM-KISAN installment of Rs 2000 credited. Never share your OTP with anyone.",
  ],
  hi: [
    "आपका PM-KISAN पैसा रुका है। जारी करने के लिए OTP बताएं।",
    "योजना फॉर्म के लिए ₹99 पंजीकरण शुल्क भरें: pmkisan-help.com",
  ],
  kn: ["ನಿಮ್ಮ PM-KISAN ಹಣ ತಡೆಹಿಡಿಯಲಾಗಿದೆ. ಬಿಡುಗಡೆಗೆ OTP ಹೇಳಿ."],
};

/**
 * "Is this a scam?": checks a pasted message for known warning signs. With the saved
 * bundle the check runs on this device (works offline, the message is never sent);
 * otherwise it asks the server. A clean result is never called "safe".
 */
export function ScamView({
  lang,
  bundle,
  onLetter,
}: {
  lang: Lang;
  bundle: Bundle | null;
  onLetter: (details: string) => void;
}) {
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<ScamCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const local = !!bundle?.scams;

  const run = async (text = message) => {
    const m = text.trim().slice(0, 4000);
    if (!m) return;
    setError(null);
    if (bundle?.scams) {
      setResult(checkMessage(bundle.scams, bundle.channels, m, lang));
      return;
    }
    setBusy(true);
    try {
      setResult((await api.scamCheck(m, lang)).check);
    } catch {
      setError(t("needsConnection", lang));
    } finally {
      setBusy(false);
    }
  };

  // Say the result again in the new language; what was pasted stays as it is.
  const shownIn = useRef(lang);
  useEffect(() => {
    if (shownIn.current === lang) return;
    shownIn.current = lang;
    if (result) void run();
  }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const risk = result?.risk;
  return (
    <div className="scam">
      <div className="hero-card">
        <div className="hero-icon">
          <IconShield size={26} />
        </div>
        <div className="hero-text">
          <h2>{t("scamTitle", lang)}</h2>
          <p>{t("scamHint", lang)}</p>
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
          <span>{t("scamTitle", lang)}</span>
          <textarea
            rows={4}
            value={message}
            placeholder={t("scamPlaceholder", lang)}
            onChange={(e) => {
              setMessage(e.target.value);
              setResult(null);
            }}
            maxLength={4000}
          />
        </label>
        <div className="examples">
          <span>{t("examples", lang)}:</span>
          {(EXAMPLES[lang] ?? EXAMPLES.en).map((ex) => (
            <button
              key={ex}
              type="button"
              className="chip chip-sm"
              onClick={() => {
                setMessage(ex);
                void run(ex);
              }}
            >
              {ex.length > 48 ? ex.slice(0, 46) + "…" : ex}
            </button>
          ))}
        </div>
        <div className="actions">
          <button type="submit" className="primary" disabled={busy || !message.trim()}>
            <IconShield size={18} /> {busy ? t("loading", lang) : t("scamCheck", lang)}
          </button>
          {local && (
            <small className="muted">
              <IconCheck size={14} /> {t("scamPrivate", lang)}
            </small>
          )}
        </div>
      </form>

      {error && (
        <p className="alert alert-error" role="alert">
          <IconAlert size={18} /> {errorText(error, lang)}
        </p>
      )}

      {result && (
        <section className="scam-result" aria-live="polite">
          <div className={`scam-verdict risk-${risk}`} role="status">
            <span className="verdict-icon" aria-hidden="true">
              {risk === "none_found" ? <IconInfo size={22} /> : <IconAlert size={22} />}
            </span>
            <p>{t(`scamRisk_${risk}` as StringKey, lang)}</p>
            <ReadAloud
              lang={lang}
              text={[t(`scamRisk_${risk}` as StringKey, lang), ...result.flags.map((f) => `${f.title}. ${f.why}`), ...result.advice].join("\n")}
            />
          </div>

          {result.flags.map((f) => (
            <article key={f.id} className={`card scam-flag sev-${f.severity}`}>
              <h3>{f.title}</h3>
              <p>{f.why}</p>
              <p className="matched">
                {t("scamFoundWords", lang)}:{" "}
                {f.evidence.map((e) => (
                  <mark key={e}>{e}</mark>
                ))}
              </p>
            </article>
          ))}

          {result.links.length > 0 && (
            <div className="card scam-links">
              <h3>{t("scamLinks", lang)}</h3>
              <ul>
                {result.links.map((l) => (
                  <li key={l.url} className={`link-${l.kind}`}>
                    <IconLink size={14} /> <code>{l.host}</code>
                    <span className={`pill ${l.official ? "pill-ok" : "pill-warn"}`}>{t(`link_${l.kind}` as StringKey, lang)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="card scam-advice">
            <h3>{t("scamAdvice", lang)}</h3>
            <ul>
              {result.advice.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>

          <div className="card scam-report">
            <h3>{t("scamReport", lang)}</h3>
            {result.report.map((c) => (
              <div key={c.id} className="channel">
                <strong>{c.name}</strong>
                <p>{c.how}</p>
                <div className="channel-actions">
                  {c.phone && (
                    <a className="btn primary" href={`tel:${c.phone}`}>
                      <IconPhone size={16} /> {t("scamCall", lang, { phone: c.phone })}
                    </a>
                  )}
                  {c.url && (
                    <a className="btn" href={c.url} target="_blank" rel="noopener noreferrer">
                      <IconLink size={16} /> {t("scamOpen", lang)}
                    </a>
                  )}
                </div>
              </div>
            ))}
            <button type="button" className="link-btn" onClick={() => onLetter(message.trim())}>
              <IconMail size={16} /> {t("scamLostMoney", lang)}
            </button>
          </div>
        </section>
      )}

      <p className="footnote">
        <IconInfo size={14} /> {t("notice", lang)}
      </p>
    </div>
  );
}
