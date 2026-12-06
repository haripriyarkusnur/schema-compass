import { useEffect, useState } from "react";
import { t } from "../i18n";
import type { Lang, Plan } from "../types";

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

export function PlanView({
  plan,
  lang,
  onMakePlan,
  canPlan,
  busy,
}: {
  plan: Plan | null;
  lang: Lang;
  onMakePlan: () => void;
  canPlan: boolean;
  busy: boolean;
}) {
  const [checked, setChecked] = useChecked("scheme-compass-plan-checked");
  const docs = plan?.steps.filter((s) => s.kind === "obtain_document") ?? [];
  const schemes = plan?.steps.filter((s) => s.kind !== "obtain_document") ?? [];
  const toggle = (id: string) => setChecked((c) => ({ ...c, [id]: !c[id] }));

  return (
    <div className="plan">
      <button className="primary" onClick={onMakePlan} disabled={!canPlan || busy}>
        {busy ? t("loading", lang) : t("makePlan", lang)}
      </button>
      {!canPlan && <p className="empty">{t("planEmpty", lang)}</p>}
      {plan && (
        <>
          <h2>{t("documentsFirst", lang)}</h2>
          <ol className="checklist">
            {docs.map((s) => (
              <li key={s.target_id}>
                <label>
                  <input type="checkbox" checked={!!checked[s.target_id]} onChange={() => toggle(s.target_id)} />
                  <span>
                    <strong>
                      {s.order}. {s.name}
                    </strong>
                    <br />
                    <small>
                      {t("from", lang)}:{" "}
                      {s.office_url ? (
                        <a href={s.office_url} target="_blank" rel="noopener noreferrer">
                          {s.issued_by}
                        </a>
                      ) : (
                        s.issued_by
                      )}
                    </small>
                  </span>
                </label>
              </li>
            ))}
          </ol>
          <h2>{t("schemesThen", lang)}</h2>
          <ol className="checklist">
            {schemes.map((s) => (
              <li key={s.target_id}>
                <label>
                  <input type="checkbox" checked={!!checked[s.target_id]} onChange={() => toggle(s.target_id)} />
                  <span>
                    <strong>
                      {s.order}. {s.name}
                    </strong>
                    {s.kind === "enroll_prerequisite" && <em> ({t("prerequisite", lang)})</em>}
                    {s.verified === false && <span className="badge badge-warn"> ! {t("notVerified", lang)}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ol>
          {plan.conflicts.map((c) => (
            <p key={`${c.a}-${c.b}`} className="conflict" role="alert">
              {c.message}
            </p>
          ))}
        </>
      )}
    </div>
  );
}
