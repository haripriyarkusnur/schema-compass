import { t } from "../i18n";
import type { Reminder } from "../tracker";
import type { Lang } from "../types";
import { IconAlert, IconBell, IconFile, IconMail, IconTool } from "./icons";

export function reminderText(r: Reminder, lang: Lang): string {
  const vars = { name: r.name, n: r.days };
  switch (r.kind) {
    case "check_status":
      return t("checkDue", lang, vars);
    case "escalate":
      return t("escalateMsg", lang, vars);
    case "doc_expiring":
      return t("docExpiring", lang, vars);
    case "doc_expired":
      return t("docExpired", lang, vars);
  }
}

/** Follow-ups and expiring documents for the open family, most pressing first. */
export function Reminders({ items, lang }: { items: Reminder[]; lang: Lang }) {
  if (!items.length) return null;
  return (
    <section className="reminders" aria-labelledby="reminders-title">
      <h2 id="reminders-title">
        <IconBell size={18} /> {t("remindersTitle", lang)} <span className="count">({items.length})</span>
      </h2>
      <ul>
        {items.map((r) => (
          <li key={`${r.kind}-${r.id}`} className={`reminder rk-${r.kind}`}>
            {r.kind.startsWith("doc") ? <IconFile size={16} /> : r.kind === "escalate" ? <IconAlert size={16} /> : <IconBell size={16} />}
            <span>{reminderText(r, lang)}</span>
            {r.kind === "escalate" && (
              <>
                <a href="#fix" className="reminder-link">
                  <IconTool size={14} /> {t("tabFix", lang)}
                </a>
                <a href={`#letter?app=${encodeURIComponent(r.id)}`} className="reminder-link">
                  <IconMail size={14} /> {t("letterWrite", lang)}
                </a>
              </>
            )}
            {r.kind.startsWith("doc") && (
              <a href="#documents" className="reminder-link">
                {t("tabDocuments", lang)}
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
