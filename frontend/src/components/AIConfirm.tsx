import { useState } from "react";
import { trLabel } from "../dataText";
import { t } from "../i18n";
import type { Lang, Proposal } from "../types";
import { IconCheck, IconSparkle } from "./icons";

function shown(value: unknown, lang: Lang) {
  if (typeof value === "boolean") return t(value ? "yes" : "no", lang);
  return trLabel(String(value), lang);
}

/**
 * What the AI understood from a typed message, each value with the user's own words.
 * Nothing is saved until the person confirms; they can untick anything that is wrong.
 */
export function AIConfirm({
  proposals,
  lang,
  onConfirm,
  onReject,
}: {
  proposals: Proposal[];
  lang: Lang;
  onConfirm: (answers: Record<string, unknown>) => void;
  onReject: () => void;
}) {
  const [keep, setKeep] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(proposals.map((p) => [p.field, true])),
  );
  const chosen = proposals.filter((p) => keep[p.field]);
  return (
    <section className="ai-confirm" aria-labelledby="ai-confirm-title">
      <h3 id="ai-confirm-title">
        <IconSparkle size={16} /> {t("aiUnderstood", lang)}
        <span className="ai-tag">{t("aiBadge", lang)}</span>
      </h3>
      <p className="ai-hint">{t("aiUnderstoodHint", lang)}</p>
      <ul>
        {proposals.map((p) => (
          <li key={p.field}>
            <label>
              <input
                type="checkbox"
                checked={!!keep[p.field]}
                onChange={(e) => setKeep((k) => ({ ...k, [p.field]: e.target.checked }))}
              />
              <span className="ac-body">
                <span className="ac-q">{p.question}</span>
                <strong className="ac-v">{shown(p.value, lang)}</strong>
                {p.evidence && (
                  <span className="ac-ev">
                    {t("aiFrom", lang)}: “{p.evidence}”
                  </span>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="ac-actions">
        <button className="ghost" onClick={onReject}>
          {t("aiAskInstead", lang)}
        </button>
        <button
          className="primary"
          disabled={!chosen.length}
          onClick={() => onConfirm(Object.fromEntries(chosen.map((p) => [p.field, p.value])))}
        >
          <IconCheck size={16} strokeWidth={3} /> {t("aiConfirm", lang)}
        </button>
      </div>
    </section>
  );
}
