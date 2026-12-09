import { useState } from "react";
import type { Family } from "../families";
import { t, type StringKey } from "../i18n";
import { impact, type Impact } from "../impact";
import type { Lang } from "../types";
import { IconCheck, IconFile, IconPrinter, IconShield } from "./icons";
import { PrintPortal } from "./Printable";

type Row = { key: StringKey; value: string; tone?: "ok" | "warn" };

function rows(m: Impact): Row[] {
  return [
    { key: "im_families", value: `${m.started}` },
    { key: "im_people", value: `${m.people}` },
    { key: "im_schemes", value: `${m.schemesFound}`, tone: "ok" },
    { key: "im_applied", value: `${m.applied}` },
    { key: "im_approved", value: `${m.approved}`, tone: "ok" },
    { key: "im_paid", value: `${m.paid}`, tone: "ok" },
    { key: "im_steps", value: `${m.stepsDone} / ${m.stepsTotal}` },
    { key: "im_docs", value: `${m.documents}` },
    { key: "im_urgent", value: `${m.urgentDeadlines}`, tone: m.urgentDeadlines ? "warn" : undefined },
    { key: "im_attention", value: `${m.needAttention}`, tone: m.needAttention ? "warn" : undefined },
  ];
}

function dateText(lang: Lang) {
  return new Date().toLocaleDateString(lang === "en" ? "en-IN" : `${lang}-IN`);
}

/** Plain text of the report (counts only), for pasting into a message to a supervisor. */
export function impactText(m: Impact, lang: Lang): string {
  return [
    `${t("impactTitle", lang)} (${t("impactAsOf", lang, { date: dateText(lang) })})`,
    ...rows(m).map((r) => `${t(r.key, lang)}: ${r.value}`),
    t("impactPrivacy", lang),
  ].join("\n");
}

/** What a helper has done on this device: counts only, never names or answers. */
export function ImpactReport({ families, lang }: { families: Family[]; lang: Lang }) {
  const m = impact(families);
  const [printing, setPrinting] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  if (m.started === 0) return null;
  const list = rows(m);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(impactText(m, lang));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* clipboard blocked: the print option still works */
    }
  };

  return (
    <section className="card impact" aria-labelledby="impact-title">
      <div className="impact-head">
        <h2 id="impact-title">{t("impactTitle", lang)}</h2>
        <p className="impact-privacy">
          <IconShield size={14} /> {t("impactPrivacy", lang)}
        </p>
      </div>
      <dl className="impact-grid">
        {list.map((r) => (
          <div key={r.key} className={`impact-stat ${r.tone ? `tone-${r.tone}` : ""}`}>
            <dt>{t(r.key, lang)}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
      <div className="impact-actions">
        <button className="ghost" onClick={() => void copy()}>
          {copied ? <IconCheck size={16} /> : <IconFile size={16} />} {copied ? t("impactCopied", lang) : t("impactCopy", lang)}
        </button>
        <button className="ghost" onClick={() => setPrinting(Date.now())}>
          <IconPrinter size={16} /> {t("impactPrint", lang)}
        </button>
      </div>
      {printing && (
        <PrintPortal key={printing} auto onDone={() => setPrinting(null)}>
          <article className="print-sheet">
            <header>
              <h1>{t("impactTitle", lang)}</h1>
              <p>
                {t("appName", lang)} · {t("impactAsOf", lang, { date: dateText(lang) })}
              </p>
            </header>
            <table className="impact-table">
              <tbody>
                {list.map((r) => (
                  <tr key={r.key}>
                    <th scope="row">{t(r.key, lang)}</th>
                    <td>{r.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <footer>{t("impactPrivacy", lang)}</footer>
          </article>
        </PrintPortal>
      )}
    </section>
  );
}
