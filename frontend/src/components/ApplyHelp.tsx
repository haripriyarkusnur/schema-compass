import { t } from "../i18n";
import type { OfflineKB } from "../offline/engine";
import type { Lang } from "../types";
import { IconCheck, IconFile, IconLink, IconShield } from "./icons";

/** Before applying: what to carry, the official website, and a scam check for calls about it. */
export function ApplyHelp({ schemeId, kb, held, lang }: { schemeId: string; kb: OfflineKB; held: string[]; lang: Lang }) {
  const scheme = kb.schemes.get(schemeId);
  if (!scheme) return null;
  const have = new Set(held);
  const names = new Map(kb.bundle.documents.map((d) => [d.id, d.name]));
  const ready = scheme.required_documents.filter((d) => have.has(d)).length;
  return (
    <details className="apply-help">
      <summary>
        {t("applyHelp", lang)} · {t("applyReady", lang, { n: ready, m: scheme.required_documents.length })}
      </summary>
      <ul>
        {scheme.required_documents.map((id) => (
          <li key={id} className={have.has(id) ? "have" : ""}>
            {have.has(id) ? <IconCheck size={15} strokeWidth={3} /> : <IconFile size={15} />}
            {names.get(id) ?? id}
            {have.has(id) && <span className="visually-hidden"> ({t("graphHeld", lang)})</span>}
          </li>
        ))}
      </ul>
      <div className="apply-links">
        <a href={scheme.source.url} target="_blank" rel="noopener noreferrer">
          <IconLink size={15} /> {t("officialSite", lang)}: {new URL(scheme.source.url).hostname}
        </a>
        <a href="#scam">
          <IconShield size={15} /> {t("applyScam", lang)}
        </a>
      </div>
    </details>
  );
}
