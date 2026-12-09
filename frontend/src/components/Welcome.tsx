import { useEffect, useState } from "react";
import { api } from "../api";
import { t, type StringKey } from "../i18n";
import type { Lang, SchemeSummary } from "../types";
import { IconBook, IconHeart, IconLeaf, IconShield, IconUsers, IconWallet } from "./icons";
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
}: {
  lang: Lang;
  onQuickStart: (label: string, answers: Record<string, unknown>) => void;
  onHousehold: () => void;
}) {
  const [schemes, setSchemes] = useState<SchemeSummary[]>([]);
  useEffect(() => {
    api
      .schemes()
      .then((r) => setSchemes(r.schemes))
      .catch(() => setSchemes([]));
  }, []);

  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <div className="welcome-hero">
        <p className="welcome-kicker">{t("welcomeKicker", lang)}</p>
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
              {t(key, lang)}
            </button>
          ))}
          <button className="quick-card quick-family" onClick={onHousehold}>
            <span className="quick-icon" aria-hidden="true">
              <IconUsers size={20} />
            </span>
            {t("qsFamily", lang)}
          </button>
        </div>
      </div>
      {schemes.length > 0 && (
        <div className="covered">
          <p className="quick-title">{t("coveredTitle", lang, { n: schemes.length })}</p>
          <ul className="covered-list">
            {schemes.map((s) => (
              <li key={s.id} className="covered-card">
                <span className="covered-level">{s.level === "state" ? s.state ?? "State" : t("levelCentral", lang)}</span>
                <strong>{s.name}</strong>
                {s.benefit && <span className="covered-benefit">{s.benefit}</span>}
                <VerifiedBadge verified={s.verified} lang={lang} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
