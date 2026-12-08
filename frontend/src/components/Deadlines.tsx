import { t, type StringKey } from "../i18n";
import type { Deadline, Lang } from "../types";
import { IconHourglass } from "./icons";
import { VerifiedBadge } from "./VerifiedBadge";

const num = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

/** Eligibility windows that close with time, soonest first (computed by the rule engine). */
export function Deadlines({ deadlines, lang }: { deadlines: Deadline[]; lang: Lang }) {
  if (!deadlines.length) return null;
  return (
    <section className="deadlines" aria-labelledby="deadlines-title">
      <h2 id="deadlines-title">
        <IconHourglass size={18} /> {t("deadlinesTitle", lang)}
      </h2>
      <ul>
        {deadlines.map((d) => {
          const key = (["deadline_age", "deadline_daughter_age"] as const).find((k) => k === `deadline_${d.field}`);
          const what = t((key ?? "deadline_generic") as StringKey, lang, { at: num(d.closes_at), rule: d.description });
          return (
            <li key={`${d.scheme_id}-${d.rule_id}`} className={`deadline urg-${d.urgency}`}>
              <span className="dl-years" aria-hidden="true">
                <strong>{num(d.years_left)}</strong>
                <small>{t("yr", lang)}</small>
              </span>
              <span className="dl-body">
                <span className="dl-scheme">{d.scheme_name}</span>
                <span className="dl-what">
                  {what} · {t("yearsLeft", lang, { n: num(d.years_left) })}
                </span>
              </span>
              <span className="dl-side">
                <span className={`pill urg-pill-${d.urgency}`}>{t(d.urgency, lang)}</span>
                {!d.verified && <VerifiedBadge verified={false} lang={lang} />}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
