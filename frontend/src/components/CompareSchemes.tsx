import { useMemo, useState } from "react";
import type { Profile } from "../explore";
import { t } from "../i18n";
import { evaluateAll, type OfflineKB } from "../offline/engine";
import type { Decision, Lang, Status } from "../types";
import { shortName } from "../names";
import { IconAlert, IconCheck, IconHelp, IconLink, IconX } from "./icons";
import { VerifiedBadge } from "./VerifiedBadge";

export const MAX_COMPARE = 3;
const ORDER: Record<Status, number> = { eligible: 0, needs_info: 1, ineligible: 2 };
const ICON = { pass: IconCheck, fail: IconX, unknown: IconHelp };

/** Up to three schemes side by side: your result, benefit, documents and every rule. */
export function CompareSchemes({ kb, profile, held, lang }: { kb: OfflineKB; profile: Profile; held: string[]; lang: Lang }) {
  const decisions = useMemo(
    () => evaluateAll(kb, profile, held).sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.scheme_name.localeCompare(b.scheme_name)),
    [kb, profile, held],
  );
  const [picked, setPicked] = useState<string[]>(() => decisions.slice(0, 2).map((d) => d.scheme_id));
  const cols = picked.map((id) => decisions.find((d) => d.scheme_id === id)).filter((d): d is Decision => !!d);
  const docName = new Map(kb.bundle.documents.map((d) => [d.id, d.name]));
  const heldSet = new Set(held);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const clashes = cols.flatMap((a, i) =>
    cols
      .slice(i + 1)
      .filter((b) => kb.schemes.get(a.scheme_id)?.conflicts_with.includes(b.scheme_id) || kb.schemes.get(b.scheme_id)?.conflicts_with.includes(a.scheme_id))
      .map((b) => `${shortName(a.scheme_name)} + ${shortName(b.scheme_name)}`),
  );

  return (
    <section className="card explore-card" aria-label={t("exCompare", lang)}>
      <p className="muted small">{t("compareHint", lang, { n: MAX_COMPARE })}</p>
      <div className="cmp-pick">
        {decisions.map((d) => {
          const on = picked.includes(d.scheme_id);
          return (
            <button key={d.scheme_id} aria-pressed={on} className={on ? "on" : ""} title={d.scheme_name} disabled={!on && picked.length >= MAX_COMPARE} onClick={() => toggle(d.scheme_id)}>
              {shortName(d.scheme_name)}
            </button>
          );
        })}
      </div>
      {clashes.map((c) => (
        <p key={c} className="alert alert-error">
          <IconAlert size={18} /> {t("graphConflict", lang)}: {c}
        </p>
      ))}
      {cols.length > 0 && (
        <div className="cmp-scroll" tabIndex={0} role="region" aria-label={t("exCompare", lang)}>
          <table className="cmp">
            <thead>
              <tr>
                <td />
                {cols.map((d) => (
                  <th key={d.scheme_id} scope="col">
                    {d.scheme_name} <VerifiedBadge verified={d.verified} lang={lang} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{t("statusLabel", lang)}</th>
                {cols.map((d) => (
                  <td key={d.scheme_id}>
                    <span className={`pill st-pill-${d.status}`}>{t(d.status, lang)}</span>
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">{t("cmpBenefit", lang)}</th>
                {cols.map((d) => (
                  <td key={d.scheme_id}>{d.benefit}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">{t("tabDocuments", lang)}</th>
                {cols.map((d) => (
                  <td key={d.scheme_id}>
                    <ul className="cmp-list">
                      {(kb.schemes.get(d.scheme_id)?.required_documents ?? []).map((id) => (
                        <li key={id} className={heldSet.has(id) ? "cmp-pass" : ""}>
                          {heldSet.has(id) ? <IconCheck size={14} /> : <span className="cmp-bullet">•</span>}
                          <span>
                            {docName.get(id) ?? id}
                            {heldSet.has(id) && <span className="visually-hidden"> ({t("graphHeld", lang)})</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">{t("rulesChecked", lang)}</th>
                {cols.map((d) => (
                  <td key={d.scheme_id}>
                    <ul className="cmp-list">
                      {d.trace.map((r) => {
                        const Icon = ICON[r.outcome];
                        const rule = kb.schemes.get(d.scheme_id)?.rules.find((x) => x.id === r.rule_id);
                        return (
                          <li key={r.rule_id} className={`cmp-${r.outcome}`}>
                            <Icon size={14} />
                            <span>{rule?.description ?? r.explanation}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">{t("officialSite", lang)}</th>
                {cols.map((d) => (
                  <td key={d.scheme_id}>
                    <a href={d.source.url} target="_blank" rel="noopener noreferrer">
                      <IconLink size={14} /> {new URL(d.source.url).hostname}
                    </a>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
