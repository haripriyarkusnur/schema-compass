import { useRef, useState } from "react";
import { t, type StringKey } from "../i18n";
import type { Family } from "../families";
import type { OfflineKB } from "../offline/engine";
import { calendarEvents, download, makeBackup, planText, readBackup, toIcs, whatsappUrl } from "../share";
import { followUp, today, usableDocuments, type Reminder } from "../tracker";
import type { Account } from "../account";
import type { Lang } from "../types";
import { Reminders } from "./Reminders";
import { IconArrowRight, IconBell, IconCheck, IconCopy, IconFile, IconHourglass, IconList, IconRoute, IconShare, IconShield, IconTrash, IconUsers } from "./icons";

/** The one thing to do now, from what is already recorded for this family. */
export function nextAction(f: Family, reminders: Reminder[]): { key: StringKey; href: string } {
  if (reminders.length) return { key: "nextReminders", href: "#plan" };
  const r = f.last?.results;
  if (!r || !Object.keys(f.last?.profile ?? {}).length) return { key: "nextStart", href: "#chat" };
  if (r.eligible.length && !f.plan) return { key: "nextPlan", href: "#plan" };
  const applied = f.applications ?? {};
  if (f.plan && r.eligible.some((d) => !applied[d.scheme_id])) return { key: "nextApply", href: "#plan" };
  if (r.needs_info.length) return { key: "nextAnswer", href: "#chat" };
  return r.eligible.length ? { key: "nextWait", href: "#plan" } : { key: "nextExplore", href: "#explore?m=whatif" };
}

/** Where one family stands, with ways to share the plan, set reminders and keep a backup. */
export function MyPage({
  family,
  families,
  reminders,
  kb,
  lang,
  onRestore,
  onDeleteAll,
  account,
  onSignOut,
}: {
  family: Family;
  families: Family[];
  reminders: Reminder[];
  kb: OfflineKB | null;
  lang: Lang;
  onRestore: (fs: Family[]) => void;
  onDeleteAll: () => void;
  account?: Pick<Account, "user" | "state">;
  onSignOut?: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ ok: boolean; key: StringKey; n?: number } | null>(null);
  const results = family.last?.results;
  const apps = Object.values(family.applications ?? {});
  const events = calendarEvents(family, lang);
  const next = nextAction(family, reminders);
  const shareable = !!results?.eligible.length;
  const text = planText(family, lang);

  const stats: { key: StringKey; value: number; href: string; Icon: typeof IconList }[] = [
    { key: "eligible", value: results?.eligible.length ?? 0, href: "#results", Icon: IconShield },
    { key: "myApplications", value: apps.length, href: "#plan", Icon: IconRoute },
    { key: "myDocuments", value: usableDocuments(family.documents).length, href: "#documents", Icon: IconFile },
    { key: "myDeadlines", value: family.last?.deadlines?.length ?? 0, href: "#results", Icon: IconHourglass },
  ];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ ok: true, key: "copiedText" });
    } catch {
      setMessage({ ok: false, key: "copyFailed" });
    }
  };

  const restore = async (f: File | undefined) => {
    if (!f) return;
    try {
      const fs = readBackup(await f.text(), kb, lang);
      if (!fs.length) throw new Error("empty");
      onRestore(fs);
      setMessage({ ok: true, key: "backupRestored", n: fs.length });
    } catch {
      setMessage({ ok: false, key: "backupBad" });
    }
  };

  return (
    <div className="my-page">
      <div className="hero-card">
        <span className="family-avatar" aria-hidden="true">
          {family.label.trim().charAt(0).toUpperCase() || "?"}
        </span>
        <div className="hero-text">
          <h2>{family.label}</h2>
          <p>{t("myHint", lang)}</p>
        </div>
        <a className="btn" href="#families">
          <IconUsers size={16} /> {t("families", lang)}
        </a>
      </div>

      <a className="next-card" href={next.href}>
        <span>
          <small>{t("nextTitle", lang)}</small>
          <strong>{t(next.key, lang)}</strong>
        </span>
        <IconArrowRight size={22} />
      </a>

      <ul className="my-stats">
        {stats.map(({ key, value, href, Icon }) => (
          <li key={key}>
            <a href={href}>
              <Icon size={18} />
              <strong>{value}</strong>
              <span>{t(key, lang)}</span>
            </a>
          </li>
        ))}
      </ul>

      <Reminders items={reminders} lang={lang} />

      {apps.length > 0 && (
        <section className="card my-card">
          <h3>{t("myApplications", lang)}</h3>
          <ul className="my-apps">
            {apps.map((a) => (
              <li key={a.scheme_id}>
                <span>
                  <strong>{a.scheme_name}</strong>
                  <small>
                    {t("appliedDaysAgo", lang, { n: followUp({ ...a, status: "applied" })?.daysSinceApplied ?? 0 })}
                    {a.reference && ` · #${a.reference}`}
                  </small>
                </span>
                <span className={`pill app-${a.status}`}>{t(`status_${a.status}` as StringKey, lang)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card my-card">
        <h3>{t("shareTitle", lang)}</h3>
        <p className="muted small">{t(shareable ? "shareHint" : "shareEmpty", lang)}</p>
        <div className="my-actions">
          {shareable && (
            <a className="btn primary" href={whatsappUrl(text)} target="_blank" rel="noopener noreferrer">
              <IconShare size={16} /> {t("sendWhatsApp", lang)}
            </a>
          )}
          <button onClick={() => void copy()} disabled={!shareable}>
            <IconCopy size={16} /> {t("letterCopy", lang)}
          </button>
          <button onClick={() => download("scheme-compass.ics", "text/calendar;charset=utf-8", toIcs(events))} disabled={!events.length}>
            <IconBell size={16} /> {t("addCalendar", lang)}
          </button>
        </div>
        {!events.length && <p className="muted small">{t("calendarEmpty", lang)}</p>}
      </section>

      {account && (
        <section className="card my-card my-account">
          <div>
            <h3>{t("acTitle", lang)}</h3>
            {account.user ? (
              <>
                <p>
                  {account.user.name} <span className="muted">{account.user.email}</span>
                </p>
                <p className={`small ${account.state === "failed" ? "save-failed" : "muted"}`} role="status">
                  {t(account.state === "failed" ? "acFailed" : account.state === "saving" ? "acSaving" : "acSaved", lang)}
                </p>
              </>
            ) : (
              <p className="muted small">{t("acPitch", lang)}</p>
            )}
          </div>
          <div className="my-actions">
            {account.user ? (
              <button onClick={onSignOut}>{t("acSignOut", lang)}</button>
            ) : (
              <>
                <a className="btn" href="#signin">{t("acSignIn", lang)}</a>
                <a className="btn primary" href="#signup">{t("acCreate", lang)}</a>
              </>
            )}
          </div>
        </section>
      )}

      <section className="card my-card">
        <h3>{t("dataTitle", lang)}</h3>
        <p className="muted small">{t(account?.user ? "acDataHint" : "dataHint", lang)}</p>
        <div className="my-actions">
          <button onClick={() => download(`scheme-compass-${today()}.json`, "application/json", makeBackup(families))}>
            <IconFile size={16} /> {t("backupSave", lang)}
          </button>
          <button onClick={() => file.current?.click()}>
            <IconCheck size={16} /> {t("backupOpen", lang)}
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            tabIndex={-1}
            aria-label={t("backupOpen", lang)}
            onChange={(e) => {
              void restore(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button className="danger" onClick={() => window.confirm(t(account?.user ? "acDeleteConfirm" : "deleteAllConfirm", lang)) && onDeleteAll()}>
            <IconTrash size={16} /> {t("deleteAll", lang)}
          </button>
        </div>
      </section>
      {message && (
        <p className={`alert ${message.ok ? "alert-soft" : "alert-error"}`} role="status">
          {t(message.key, lang, { n: message.n ?? 0 })}
        </p>
      )}
    </div>
  );
}
