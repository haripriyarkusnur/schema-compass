import { t } from "../i18n";
import type { Decision, Lang, NearMiss, Outcome, Results, Status } from "../types";
import { VerifiedBadge } from "./VerifiedBadge";

const OUTCOME_LABEL: Record<Outcome, string> = { pass: "✓", fail: "✗", unknown: "?" };
const OUTCOME_TEXT: Record<Outcome, string> = { pass: "met", fail: "not met", unknown: "unknown" };
const GROUPS: Status[] = ["eligible", "needs_info", "ineligible"];

function isTodo(clause: string) {
  return !clause.trim() || clause.trim().toUpperCase() === "TODO";
}

function Trace({ decision, lang }: { decision: Decision; lang: Lang }) {
  return (
    <ol className="trace">
      {decision.trace.map((r) => (
        <li key={r.rule_id} className={`trace-${r.outcome}`}>
          <span className="outcome" aria-label={OUTCOME_TEXT[r.outcome]}>
            {OUTCOME_LABEL[r.outcome]}
          </span>
          <span className="explanation">{r.explanation}</span>
          <span className="source">
            {t("source", lang)}:{" "}
            <a href={r.source.url} target="_blank" rel="noopener noreferrer">
              {new URL(r.source.url).hostname}
            </a>
            {isTodo(r.source.clause) ? (
              <em className="todo"> ({t("clauseTodo", lang)})</em>
            ) : (
              <> - {r.source.clause}</>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

function SchemeCard({ decision, lang }: { decision: Decision; lang: Lang }) {
  return (
    <li className={`card status-${decision.status}`}>
      <details>
        <summary>
          <span className="scheme-name">{decision.scheme_name}</span>
          <VerifiedBadge verified={decision.verified} lang={lang} />
        </summary>
        <p className="benefit">{decision.benefit}</p>
        {decision.missing_fields.length > 0 && (
          <p className="missing">
            {t("missingInfo", lang)}: {decision.missing_fields.join(", ")}
          </p>
        )}
        <h4 className="visually-hidden">{t("showRules", lang)}</h4>
        <Trace decision={decision} lang={lang} />
      </details>
    </li>
  );
}

export function ResultsView({
  results,
  nearMisses = [],
  lang,
}: {
  results: Results | null;
  nearMisses?: NearMiss[];
  lang: Lang;
}) {
  if (!results) return <p className="empty">{t("noResults", lang)}</p>;
  return (
    <div className="results">
      {GROUPS.map((g) => (
        <section key={g} aria-labelledby={`group-${g}`} className={`group group-${g}`}>
          <h2 id={`group-${g}`}>
            {t(g, lang)} <span className="count">({results[g].length})</span>
          </h2>
          {results[g].length > 0 && (
            <ul className="cards">
              {results[g].map((d) => (
                <SchemeCard key={d.scheme_id} decision={d} lang={lang} />
              ))}
            </ul>
          )}
        </section>
      ))}
      {nearMisses.length > 0 && (
        <section aria-labelledby="group-near" className="group group-near">
          <h2 id="group-near">{t("almost", lang)}</h2>
          <ul className="cards">
            {nearMisses.map((n) => (
              <li key={n.scheme_id} className="card">
                <strong>{n.scheme_name}</strong>: {n.failed_rule.explanation}
                {n.fixable && <span className="badge badge-ok"> {t("fixable", lang)}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
