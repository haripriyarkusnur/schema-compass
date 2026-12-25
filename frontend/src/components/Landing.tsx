import { useMemo } from "react";
import { EXAMPLES, type Example } from "../examples";
import { t } from "../i18n";
import { metRule } from "../names";
import { evaluateAll, neededDocuments, orderDocuments, type OfflineKB } from "../offline/engine";
import type { Lang } from "../types";
import { AgeDial } from "./AgeDial";
import { IconArrowRight, IconCheck } from "./icons";

/**
 * The page a first-time visitor sees. What it shows is the product working: the dial and
 * the sample answers are computed from the saved rules, not drawn for the page.
 */
export function Landing({ lang, kb, signedIn, onExample }: { lang: Lang; kb: OfflineKB | null; signedIn: boolean; onExample: (ex: Example) => void }) {
  const sample = useMemo(() => {
    if (!kb) return null;
    const decisions = evaluateAll(kb, EXAMPLES[0].answers).filter((d) => d.status === "eligible");
    const shown = decisions.find((d) => d.scheme_id === "pm_kisan") ?? decisions[0];
    if (!shown) return null;
    const names = new Map(kb.bundle.documents.map((d) => [d.id, d.name]));
    const roots = decisions.flatMap((d) => kb.schemes.get(d.scheme_id)?.required_documents ?? []);
    return { shown, docs: orderDocuments(kb, neededDocuments(kb, roots)).map((id) => names.get(id) ?? id) };
  }, [kb]);

  return (
    <main className="landing">
      <section className="hero">
        <div className="hero-in">
          <div className="hero-copy">
            <h1>{t("welcomeTitle", lang)}</h1>
            <p>{t("laSub", lang)}</p>
            <div className="hero-actions">
              <a className="btn hero-main" href="#chat">
                {t("laStart", lang)} <IconArrowRight size={18} />
              </a>
              <a className="btn hero-alt" href={signedIn ? "#me" : "#signup"}>
                {t(signedIn ? "myPage" : "acCreate", lang)}
              </a>
            </div>
            {!signedIn && <p className="hero-note">{t("laNoAccount", lang)}</p>}
          </div>
          <AgeDial kb={kb} lang={lang} />
        </div>
      </section>

      <section className="la-try">
        <h2>{t("laTryTitle", lang)}</h2>
        <div className="la-people">
          {EXAMPLES.map((ex) => (
            <button key={ex.id} onClick={() => onExample(ex)}>
              <span>{t(ex.label, lang)}</span>
              <IconArrowRight size={18} />
            </button>
          ))}
        </div>
        <p className="muted">{t("exampleHint", lang)}</p>
      </section>

      <section className="la-row">
        <div>
          <h2>{t("laWhyTitle", lang)}</h2>
          <p>{t("laWhyText", lang)}</p>
        </div>
        {sample && (
          <figure className="la-sample">
            <figcaption>{sample.shown.scheme_name}</figcaption>
            <ul className="la-rules">
              {sample.shown.trace.slice(0, 4).map((r) => (
                <li key={r.rule_id}>
                  <IconCheck size={16} strokeWidth={2.6} />
                  <span>{metRule(r.explanation, lang)}</span>
                </li>
              ))}
            </ul>
          </figure>
        )}
      </section>

      <section className="la-row la-flip">
        <div>
          <h2>{t("laOrderTitle", lang)}</h2>
          <p>{t("laOrderText", lang)}</p>
        </div>
        {sample && (
          <figure className="la-sample">
            <figcaption>{t("documentsFirst", lang)}</figcaption>
            <ol className="la-steps">
              {sample.docs.slice(0, 4).map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ol>
          </figure>
        )}
      </section>

      <section className="la-row">
        <div>
          <h2>{t("laScamTitle", lang)}</h2>
          <p>{t("laScamText", lang)}</p>
          <a className="la-link" href="#scam">
            {t("laScamLink", lang)} <IconArrowRight size={16} />
          </a>
        </div>
        <figure className="la-sample la-sms">
          <figcaption>{t("laSmsFrom", lang)}</figcaption>
          <blockquote>
            {t("laSms1", lang)} <mark>{t("laSms2", lang)}</mark>
          </blockquote>
          <p>{t("laSmsWhy", lang)}</p>
        </figure>
      </section>

      <section className="la-end">
        <h2>{t("laEndTitle", lang)}</h2>
        <a className="btn hero-main" href="#chat">
          {t("laStart", lang)} <IconArrowRight size={18} />
        </a>
      </section>

      <footer className="la-foot">
        <p>{t("laNotGov", lang)}</p>
        <p>{t("notice", lang)}</p>
      </footer>
    </main>
  );
}
