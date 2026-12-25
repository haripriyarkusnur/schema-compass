import { useEffect, useState } from "react";
import { sentence } from "../dataText";
import { t } from "../i18n";
import type { Deadline, Lang, Plan, PlanStep } from "../types";
import { Deadlines } from "./Deadlines";
import { ReadAloud } from "./ReadAloud";
import { Reminders } from "./Reminders";
import { ApplyHelp } from "./ApplyHelp";
import { TrackApply } from "./TrackApply";
import type { OfflineKB } from "../offline/engine";
import type { Application, Reminder } from "../tracker";
import { IconAlert, IconCheck, IconFile, IconPin, IconRoute, IconSparkle } from "./icons";

function useChecked(key: string) {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "{}");
    } catch {
      return {};
    }
  });
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(checked));
  }, [key, checked]);
  return [checked, setChecked] as const;
}

function Step({
  s,
  lang,
  done,
  onToggle,
  app,
  onApplication,
  kb,
  held = [],
}: {
  s: PlanStep;
  lang: Lang;
  done: boolean;
  onToggle: () => void;
  app?: Application;
  onApplication?: (a: Application | null) => void;
  kb?: OfflineKB | null;
  held?: string[];
}) {
  return (
    <li className={`step ${done ? "done" : ""} kind-${s.kind}`}>
      <label>
        <input type="checkbox" checked={done} onChange={onToggle} className="visually-hidden" />
        <span className="step-num" aria-hidden="true">
          {done ? <IconCheck size={16} strokeWidth={3} /> : s.order}
        </span>
        <span className="step-body">
          <span className="step-title">
            {s.name}
            {s.kind === "enroll_prerequisite" && <em className="pill pill-muted">{t("prerequisite", lang)}</em>}
            {s.verified === false && <span className="badge badge-warn">{t("notVerified", lang)}</span>}
          </span>
          {s.issued_by && (
            <span className="step-office">
              <IconPin size={14} />
              {t("from", lang)}:{" "}
              {s.office_url ? (
                <a href={s.office_url} target="_blank" rel="noopener noreferrer">
                  {s.issued_by}
                </a>
              ) : (
                s.issued_by
              )}
            </span>
          )}
        </span>
        <span className={`tick ${done ? "on" : ""}`} aria-hidden="true">
          <IconCheck size={16} strokeWidth={3} />
        </span>
      </label>
      {s.kind === "apply" && kb && !app && <ApplyHelp schemeId={s.target_id} kb={kb} held={held} lang={lang} />}
      {s.kind === "apply" && onApplication && (
        <TrackApply schemeId={s.target_id} schemeName={s.name} app={app} lang={lang} onChange={onApplication} />
      )}
    </li>
  );
}

export function PlanView({
  plan,
  lang,
  onMakePlan,
  canPlan,
  busy,
  deadlines = [],
  storageKey = "scheme-compass-plan-checked",
  applications = {},
  onApplication,
  reminders = [],
  kb,
  held,
}: {
  plan: Plan | null;
  lang: Lang;
  onMakePlan: () => void;
  canPlan: boolean;
  busy: boolean;
  deadlines?: Deadline[];
  storageKey?: string;
  applications?: Record<string, Application>;
  onApplication?: (schemeId: string, a: Application | null) => void;
  reminders?: Reminder[];
  kb?: OfflineKB | null;
  held?: string[];
}) {
  const [checked, setChecked] = useChecked(storageKey);
  const docs = plan?.steps.filter((s) => s.kind === "obtain_document") ?? [];
  const schemes = plan?.steps.filter((s) => s.kind !== "obtain_document") ?? [];
  const planDeadlines = deadlines.filter((d) => plan?.steps.some((s) => s.target_id === d.scheme_id));
  const toggle = (id: string) => setChecked((c) => ({ ...c, [id]: !c[id] }));
  const total = plan?.steps.length ?? 0;
  const done = plan?.steps.filter((s) => checked[s.target_id]).length ?? 0;

  return (
    <div className="plan">
      <div className="hero-card">
        <div className="hero-icon">
          <IconRoute size={26} />
        </div>
        <div className="hero-text">
          <h2>
            {t("tabPlan", lang)}
            {plan && (
              <ReadAloud
                lang={lang}
                text={plan.steps
                  .map((s) => `${t("step", lang)} ${s.order}: ${s.name}${s.issued_by ? `. ${t("from", lang)}: ${s.issued_by}` : ""}`)
                  .join("\n")}
              />
            )}
          </h2>
          <p>{canPlan ? t("planHint", lang) : t("planEmpty", lang)}</p>
          {plan && total > 0 && (
            <div className="progress" aria-label={t("progress", lang, { n: done, m: total })}>
              <div className="bar">
                <span style={{ width: `${(100 * done) / total}%` }} />
              </div>
              <small>{t("progress", lang, { n: done, m: total })}</small>
            </div>
          )}
        </div>
        <button className={plan ? "" : "primary"} onClick={onMakePlan} disabled={!canPlan || busy}>
          <IconSparkle size={18} />
          {busy ? t("loading", lang) : t("makePlan", lang)}
        </button>
      </div>

      <Reminders items={reminders} lang={lang} />
      {plan && (
        <div className={`split ${planDeadlines.length ? "" : "single"}`}>
          <div>
          {docs.length > 0 && (
            <section className="plan-section">
              <h3>
                <IconFile size={18} /> {t("documentsFirst", lang)}
              </h3>
              <ol className="timeline">
                {docs.map((s) => (
                  <Step key={s.target_id} s={s} lang={lang} done={!!checked[s.target_id]} onToggle={() => toggle(s.target_id)} />
                ))}
              </ol>
            </section>
          )}
          <section className="plan-section">
            <h3>
              <IconRoute size={18} /> {t("schemesThen", lang)}
            </h3>
            <ol className="timeline">
              {schemes.map((s) => (
                <Step
                  key={s.target_id}
                  s={s}
                  lang={lang}
                  done={!!checked[s.target_id]}
                  onToggle={() => toggle(s.target_id)}
                  app={applications[s.target_id]}
                  onApplication={onApplication && ((a) => onApplication(s.target_id, a))}
                  kb={kb}
                  held={held}
                />
              ))}
            </ol>
          </section>
          {plan.conflicts.map((c) => (
            <p key={`${c.a}-${c.b}`} className="alert alert-error" role="alert">
              <IconAlert size={18} /> {sentence(c.message, lang)}
            </p>
          ))}
          </div>
          {planDeadlines.length > 0 && (
            <aside className="side">
              <Deadlines deadlines={planDeadlines} lang={lang} />
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
