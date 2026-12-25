import { t, type StringKey } from "../i18n";
import type { Deadline, Lang } from "../types";
import { IconHourglass } from "./icons";
import { ReadAloud } from "./ReadAloud";
import { VerifiedBadge } from "./VerifiedBadge";

const num = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

/** "Join before you turn 41 · within 3 year(s)" in the chosen language. */
export function deadlineText(d: Deadline, lang: Lang): string {
  const key = (["deadline_age", "deadline_daughter_age"] as const).find((k) => k === `deadline_${d.field}`);
  const what = t((key ?? "deadline_generic") as StringKey, lang, { at: num(d.closes_at), rule: d.description });
  return `${what} · ${t("yearsLeft", lang, { n: num(d.years_left) })}`;
}

/** Eligibility windows that close with time, soonest first (computed by the rule engine). */
export function Deadlines({ deadlines, lang }: { deadlines: Deadline[]; lang: Lang }) {
  if (!deadlines.length) return null;
  return (
    <section className="deadlines" aria-labelledby="deadlines-title">
      <h2 id="deadlines-title">
        <IconHourglass size={18} /> {t("deadlinesTitle", lang)}
        <ReadAloud
          lang={lang}
          text={[t("deadlinesTitle", lang), ...deadlines.map((d) => `${d.scheme_name}: ${deadlineText(d, lang).replace(" · ", ", ")}`)].join("\n")}
        />
      </h2>
      <ul>
        {deadlines.map((d) => {
          return (
            <li key={`${d.scheme_id}-${d.rule_id}`} className={`deadline urg-${d.urgency}`}>
              <span className="dl-years" aria-hidden="true">
                <strong>{num(d.years_left)}</strong>
                <small>{t("yr", lang)}</small>
              </span>
              <span className="dl-body">
                <span className="dl-scheme">{d.scheme_name}</span>
                <span className="dl-what">{deadlineText(d, lang).split(" · ")[0]}</span>
                {d.urgency !== "later" && <span className="dl-urg">{t(d.urgency, lang)}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {/* said once for the list, not on every row */}
      {deadlines.some((d) => !d.verified) && <VerifiedBadge verified={false} lang={lang} />}
    </section>
  );
}
