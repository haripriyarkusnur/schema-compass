import { metRule } from "../names";
import { documentName } from "../dataText";
import { useEffect, useRef } from "react";
import { t } from "../i18n";
import type { Decision, Lang, RuleResult } from "../types";
import { IconAlert, IconCheck, IconPrinter, IconShield, IconX } from "./icons";
import { PrintPortal } from "./Printable";

export const isTodoClause = (clause: string) => !clause.trim() || clause.trim().toUpperCase() === "TODO";

function host(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function Rule({ r, lang }: { r: RuleResult; lang: Lang }) {
  return (
    <li className="proof-rule">
      <span className="proof-mark" aria-label={t("proofMet", lang)}>
        <IconCheck size={16} strokeWidth={3} />
      </span>
      <div>
        <p className="proof-text">{metRule(r.explanation, lang)}</p>
        <p className="proof-src">
          {t("source", lang)}: <span className="proof-url">{r.source.url}</span>
          {isTodoClause(r.source.clause) ? <em> · {t("clauseTodo", lang)}</em> : <> · {r.source.clause}</>}
        </p>
      </div>
    </li>
  );
}

/**
 * "Show the officer": one screen (or one printed page) that says why the engine thinks this
 * person qualifies, rule by rule, with the answer given and the source for each rule. If the
 * rules are not verified against the official text, that is stamped on it plainly.
 * It is evidence for a conversation with the office, never a decision.
 */
export function ProofCard({
  decision,
  holder,
  lang,
  onClose,
}: {
  decision: Decision;
  holder: string;
  lang: Lang;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const rules = decision.trace.filter((r) => r.outcome === "pass");
  const date = new Date().toLocaleDateString(lang === "en" ? "en-IN" : `${lang}-IN`);

  return (
    <PrintPortal onScreen className="proof-overlay" label={t("proofTitle", lang, { scheme: decision.scheme_name })}>
      <div className="proof-toolbar no-print">
        <button className="primary" onClick={() => window.print?.()}>
          <IconPrinter size={18} /> {t("print", lang)}
        </button>
        <button ref={closeRef} className="ghost" onClick={onClose}>
          <IconX size={18} /> {t("close", lang)}
        </button>
      </div>
      <article className="proof-card">
        <header>
          <p className="proof-kicker">{t("proofKicker", lang)}</p>
          <h1>{decision.scheme_name}</h1>
          <p className="proof-for">
            {t("proofFor", lang, { name: holder })} · {t("checkedOn", lang, { date })}
          </p>
        </header>

        {decision.verified ? (
          <p className="proof-stamp stamp-ok">
            <IconShield size={20} /> {t("proofVerified", lang)}
          </p>
        ) : (
          <p className="proof-stamp stamp-unverified" role="note">
            <IconAlert size={20} />
            <span>
              <strong>{t("proofUnverifiedHead", lang)}</strong> {t("proofUnverified", lang)}
            </span>
          </p>
        )}

        <h2>{t("proofWhy", lang, { name: holder })}</h2>
        <ol className="proof-rules">
          {rules.map((r) => (
            <Rule key={r.rule_id} r={r} lang={lang} />
          ))}
        </ol>

        {decision.missing_documents.length > 0 && (
          <>
            <h2>{t("proofDocs", lang)}</h2>
            <ul className="proof-docs">
              {decision.missing_documents.map((d) => (
                <li key={d}>{documentName(d, lang)}</li>
              ))}
            </ul>
          </>
        )}

        <footer>
          <p>{t("proofFooter", lang)}</p>
          <p>
            {t("proofSchemeSource", lang)}: {host(decision.source.url)}
            {!isTodoClause(decision.source.clause) && <> · {decision.source.clause}</>}
          </p>
        </footer>
      </article>
    </PrintPortal>
  );
}
