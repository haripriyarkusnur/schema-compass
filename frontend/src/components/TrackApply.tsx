import { useState } from "react";
import { t, type StringKey } from "../i18n";
import { followUp, today, type Application, type AppStatus } from "../tracker";
import type { Lang } from "../types";
import { IconBell, IconCheck, IconMail, IconTool } from "./icons";

const STATUSES: AppStatus[] = ["applied", "approved", "paid", "rejected"];

/** Per-scheme tracker under an "apply" step: record the application, then follow it up. */
export function TrackApply({
  schemeId,
  schemeName,
  app,
  lang,
  onChange,
}: {
  schemeId: string;
  schemeName: string;
  app?: Application;
  lang: Lang;
  onChange: (a: Application | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today());
  const [ref, setRef] = useState("");

  if (!app) {
    if (!open)
      return (
        <button type="button" className="track-btn" onClick={() => setOpen(true)}>
          <IconCheck size={15} strokeWidth={3} /> {t("trackApplied", lang)}
        </button>
      );
    return (
      <form
        className="track-form"
        onSubmit={(e) => {
          e.preventDefault();
          onChange({ scheme_id: schemeId, scheme_name: schemeName, status: "applied", appliedOn: date, reference: ref.trim() || undefined });
          setOpen(false);
        }}
      >
        <label>
          <span>{t("appliedOn", lang)}</span>
          <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label>
          <span>{t("reference", lang)}</span>
          <input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={60} />
        </label>
        <button type="submit" className="primary">
          {t("save", lang)}
        </button>
      </form>
    );
  }

  const f = followUp(app);
  return (
    <div className={`track status-${app.status}`}>
      <div className="track-row">
        <label className="track-status">
          <span className="visually-hidden">{t("statusLabel", lang)}</span>
          <select value={app.status} onChange={(e) => onChange({ ...app, status: e.target.value as AppStatus })}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`status_${s}` as StringKey, lang)}
              </option>
            ))}
          </select>
        </label>
        <span className="track-meta">
          {t("appliedDaysAgo", lang, { n: f?.daysSinceApplied ?? 0 })}
          {app.reference && ` · #${app.reference}`}
          {f && app.lastChecked && ` · ${t("lastChecked", lang, { n: f.daysSinceCheck })}`}
        </span>
        {f && (
          <button type="button" className={`chip chip-sm ${f.due ? "due" : ""}`} onClick={() => onChange({ ...app, lastChecked: today() })}>
            {f.due && <IconBell size={14} />} {t("checkedToday", lang)}
          </button>
        )}
      </div>
      {(app.status === "rejected" || f?.escalate) && (
        <span className="track-links">
          <a className="track-fix" href="#fix">
            <IconTool size={15} /> {t("openFix", lang)}
          </a>
          <a className="track-fix" href={`#letter?app=${encodeURIComponent(schemeId)}`}>
            <IconMail size={15} /> {t("letterWrite", lang)}
          </a>
        </span>
      )}
    </div>
  );
}
