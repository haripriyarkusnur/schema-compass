import { useEffect, useState } from "react";
import { api } from "../api";
import { localize } from "../dataText";
import { t, type StringKey } from "../i18n";
import type { Lang, SchemeSummary } from "../types";
import { IconBook, IconChevron, IconHeart, IconLeaf, IconShield, IconUsers, IconWallet } from "./icons";
import { EXAMPLES, type Example } from "../examples";
import { shortName } from "../names";
import { VerifiedBadge } from "./VerifiedBadge";

/** A quick start states one fact the person picks themselves; nothing is guessed. */
export const QUICK_STARTS: { key: StringKey; answers: Record<string, unknown>; Icon: typeof IconLeaf }[] = [
  { key: "qsFarmer", answers: { owns_cultivable_land: true }, Icon: IconLeaf },
  { key: "qsDaughter", answers: { has_daughter: true }, Icon: IconHeart },
  { key: "qsBank", answers: { has_savings_bank_account: true }, Icon: IconWallet },
];

const PROMISES: { key: StringKey; Icon: typeof IconLeaf }[] = [
  { key: "promiseRules", Icon: IconShield },
  { key: "promiseSources", Icon: IconBook },
  { key: "promiseFamily", Icon: IconUsers },
];

/** First screen of a new conversation: what this is, quick ways to start, schemes covered. */
export function Welcome({
  lang,
  onQuickStart,
  onHousehold,
  onExample,
}: {
  lang: Lang;
  onQuickStart: (label: string, answers: Record<string, unknown>) => void;
  onHousehold: () => void;
  onExample: (ex: Example) => void;
}) {
  const [schemes, setSchemes] = useState<SchemeSummary[]>([]);
  useEffect(() => {
    api
      .schemes()
      .then((r) => setSchemes(r.schemes))
      .catch(() => setSchemes([]));
  }, []);

  const covered = localize(schemes, lang);
  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <div className="welcome-top">
      <div className="welcome-hero">
        <h2 id="welcome-title">{t("welcomeTitle", lang)}</h2>
        <p className="welcome-sub">{t("welcomeSub", lang)}</p>
        <ul className="promises">
          {PROMISES.map(({ key, Icon }) => (
            <li key={key}>
              <Icon size={16} /> {t(key, lang)}
            </li>
          ))}
        </ul>
      </div>
      <div className="quick">
        <p className="quick-title">{t("quickTitle", lang)}</p>
        <div className="quick-grid">
          {QUICK_STARTS.map(({ key, answers, Icon }) => (
            <button key={key} className="quick-card" onClick={() => onQuickStart(t(key, lang), answers)}>
              <span className="quick-icon" aria-hidden="true">
                <Icon size={20} />
              </span>
              <span>{t(key, lang)}</span>
              <IconChevron size={18} />
            </button>
          ))}
          <button className="quick-card quick-family" onClick={onHousehold}>
            <span className="quick-icon" aria-hidden="true">
              <IconUsers size={20} />
            </span>
            <span>{t("qsFamily", lang)}</span>
            <IconChevron size={18} />
          </button>
        </div>
      <div className="try-examples">
        <p className="quick-title">{t("exampleTitle", lang)}</p>
        <div className="example-row">
          {EXAMPLES.map((ex) => (
            <button key={ex.id} className="suggest-chip" onClick={() => onExample(ex)}>
              {t(ex.label, lang)}
            </button>
          ))}
        </div>
        <p className="muted small">{t("exampleHint", lang)}</p>
      </div>
      </div>
      </div>
      {schemes.length > 0 && (
        <div className="covered">
          <p className="quick-title">{t("coveredTitle", lang, { n: schemes.length })}</p>
          <ul className="covered-chips" aria-hidden="true">
            {covered.map((s) => (
              <li key={s.id} title={s.name}>{shortName(s.name)}</li>
            ))}
          </ul>
          <details className="covered-more">
            <summary>{t("coveredMore", lang)}</summary>
          <ul className="covered-list">
            {covered.map((s) => (
              <li key={s.id} className="covered-card">
                <span className="covered-level">{s.level === "state" ? s.state ?? "State" : t("levelCentral", lang)}</span>
                <strong>{s.name}</strong>
                {s.benefit && <span className="covered-benefit">{s.benefit}</span>}
                <VerifiedBadge verified={s.verified} lang={lang} />
              </li>
            ))}
          </ul>
          </details>
        </div>
      )}
    </section>
  );
}
