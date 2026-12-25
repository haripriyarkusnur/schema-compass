import { useState, type ReactNode } from "react";
import { plainRule } from "../names";
import { questionFor } from "../dataText";
import { t, type StringKey } from "../i18n";
import type { Deadline, Decision, Lang, NearMiss, Outcome, Results, Status } from "../types";
import { Deadlines } from "./Deadlines";
import { IconAlert, IconCheck, IconChevron, IconHelp, IconLink, IconList, IconShield, IconSparkle, IconX } from "./icons";
import { ProofCard } from "./ProofCard";
import { AskSources, ExplainSimply } from "./SchemeAI";
import { VerifiedBadge } from "./VerifiedBadge";

const OUTCOME_TEXT: Record<Outcome, StringKey> = { pass: "ruleMet", fail: "ruleNotMet", unknown: "ruleUnknown" };
const GROUPS: Status[] = ["eligible", "needs_info", "ineligible"];

function isTodo(clause: string) {
  return !clause.trim() || clause.trim().toUpperCase() === "TODO";
}

function OutcomeIcon({ outcome, lang }: { outcome: Outcome; lang: Lang }) {
  const Icon = outcome === "pass" ? IconCheck : outcome === "fail" ? IconX : IconHelp;
  return (
    <span className={`dot dot-${outcome}`} role="img" aria-label={t(OUTCOME_TEXT[outcome], lang)}>
      <Icon size={14} strokeWidth={3} />
    </span>
  );
}

export function StatusIcon({ status, size = 22 }: { status: Status; size?: number }) {
  const Icon = status === "eligible" ? IconCheck : status === "ineligible" ? IconX : IconHelp;
  return (
    <span className={`status-icon si-${status}`} aria-hidden="true">
      <Icon size={size} strokeWidth={2.5} />
    </span>
  );
}

function Trace({ decision, lang }: { decision: Decision; lang: Lang }) {
  return (
    <ol className="trace" aria-label={t("rulesChecked", lang)}>
      {decision.trace.map((r) => (
        <li key={r.rule_id} className={`trace-${r.outcome}`}>
          <OutcomeIcon outcome={r.outcome} lang={lang} />
          <div className="trace-body">
            <span className="explanation">{plainRule(r.explanation, lang)}</span>
            <span className="source">
              <IconLink size={13} />
              {t("source", lang)}:{" "}
              <a href={r.source.url} target="_blank" rel="noopener noreferrer">
                {new URL(r.source.url).hostname}
              </a>
              {isTodo(r.source.clause) ? (
                <em className="todo"> ({t("clauseTodo", lang)})</em>
              ) : (
                <> · {r.source.clause}</>
              )}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}

export interface AIContext {
  sources?: boolean; // official documents are indexed, so questions can be answered
  enabled: boolean; // a model is configured (explanations); asking works without one
  profile: Record<string, unknown>;
  held: string[];
}

function SchemeCard({
  decision,
  lang,
  onProof,
  ai,
}: {
  decision: Decision;
  lang: Lang;
  onProof?: () => void;
  ai?: AIContext;
}) {
  return (
    <li className={`card scheme status-${decision.status}`}>
      <details>
        <summary>
          <StatusIcon status={decision.status} />
          <span className="scheme-head">
            <span className="scheme-name">{decision.scheme_name}</span>
            <span className="scheme-benefit">{decision.benefit}</span>
          </span>
          <VerifiedBadge verified={decision.verified} lang={lang} />
          <IconChevron className="chev" size={18} />
        </summary>
        <div className="scheme-body">
          {decision.missing_fields.length > 0 && (
            <p className="missing">
              <IconHelp size={16} />
              {t("missingInfo", lang)}: {decision.missing_fields.map((f) => questionFor(f, lang)).join(" ")}
            </p>
          )}
          <h4 className="trace-title">{t("rulesChecked", lang)}</h4>
          <Trace decision={decision} lang={lang} />
          {onProof && decision.status === "eligible" && (
            <button className="ghost proof-btn" onClick={onProof}>
              <IconShield size={16} /> {t("showOfficer", lang)}
            </button>
          )}
          {ai?.enabled && <ExplainSimply decision={decision} profile={ai.profile} held={ai.held} lang={lang} />}
          {ai && ai.sources !== false && <AskSources schemeId={decision.scheme_id} lang={lang} />}
        </div>
      </details>
    </li>
  );
}

export function ResultsView({
  results,
  nearMisses = [],
  deadlines = [],
  lang,
  holder,
  ai,
  aside,
}: {
  results: Results | null;
  nearMisses?: NearMiss[];
  deadlines?: Deadline[];
  lang: Lang;
  holder?: string;
  ai?: AIContext;
  /** shown at the end of the side column */
  aside?: ReactNode;
}) {
  const [proof, setProof] = useState<Decision | null>(null);
  if (!results)
    return (
      <div className="empty-state">
        <div className="empty-icon">
          <IconList size={32} />
        </div>
        <p className="empty">{t("noResults", lang)}</p>
      </div>
    );
  const n = results.eligible.length;
  const m = results.needs_info.length;
  return (
    <div className="results">
      <section className={`results-hero ${n ? "" : "none"}`} aria-live="polite">
        <span className="rh-number" aria-hidden="true">
          {n}
        </span>
        <div className="rh-text">
          <h2>{n ? t("resultsHero", lang, { n }) : t("resultsHeroNone", lang)}</h2>
          {m > 0 && <p>{t("resultsHeroSub", lang, { m })}</p>}
          <nav className="stats" aria-label={t("tabResults", lang)}>
            {GROUPS.filter((g) => results[g].length > 0).map((g) => (
              // not a "#..." link: the part after # chooses the page in this app
              <button key={g} onClick={() => document.getElementById(`section-${g}`)?.scrollIntoView?.({ behavior: "smooth" })}>
                <strong>{results[g].length}</strong> {t(g, lang)}
              </button>
            ))}
          </nav>
        </div>
        {n > 0 && (
          <a className="rh-cta" href="#plan">
            {t("resultsHeroCta", lang)} →
          </a>
        )}
      </section>
      <div className="split">
        <div>
      {GROUPS.filter((g) => results[g].length > 0).map((g) => (
        <section key={g} id={`section-${g}`} aria-labelledby={`group-${g}`} className={`group group-${g}`}>
          <h2 id={`group-${g}`}>
            {t(g, lang)} <span className="count">({results[g].length})</span>
          </h2>
            <ul className="cards">
              {results[g].map((d) => (
                <SchemeCard key={d.scheme_id} decision={d} lang={lang} onProof={holder ? () => setProof(d) : undefined} ai={ai} />
              ))}
            </ul>
        </section>
      ))}
        </div>
        <aside className="side">
      <Deadlines deadlines={deadlines} lang={lang} />
      {nearMisses.length > 0 && (
        <section aria-labelledby="group-near" className="near">
          <h2 id="group-near">
            <IconSparkle size={18} /> {t("almost", lang)}
          </h2>
          <ul className="near-list">
            {nearMisses.map((n) => (
              <li key={n.scheme_id}>
                <strong>{n.scheme_name}</strong>
                <span>{plainRule(n.failed_rule.explanation, lang)}</span>
                {n.fixable && <span className="badge badge-ok">{t("fixable", lang)}</span>}
              </li>
            ))}
          </ul>
          <a className="near-explore" href="#explore?m=whatif">
            {t("nearExplore", lang)} →
          </a>
        </section>
      )}
          <a className="near-explore" href="#explore?m=compare">
            {t("compareLink", lang)} →
          </a>
          {aside}
        </aside>
      </div>
      <p className="footnote">
        <IconAlert size={14} /> {t("notice", lang)}
      </p>
      {proof && holder && <ProofCard decision={proof} holder={holder} lang={lang} onClose={() => setProof(null)} />}
    </div>
  );
}
