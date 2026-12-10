import { t } from "../i18n";
import type { Lang } from "../types";
import { IconMail, IconShield, IconTool } from "./icons";

export type HelpView = "fix" | "scam" | "letter";

/** The help hub's sub-navigation: Fix a problem / Is this a scam? / Complaint letter. */
export function HelpNav({ view, lang, onView }: { view: HelpView; lang: Lang; onView: (v: HelpView) => void }) {
  const items = [
    { id: "fix", key: "helpFix", Icon: IconTool },
    { id: "scam", key: "helpScam", Icon: IconShield },
    { id: "letter", key: "helpLetter", Icon: IconMail },
  ] as const;
  return (
    <nav className="help-nav segmented" aria-label={t("tabFix", lang)}>
      {items.map(({ id, key, Icon }) => (
        <button key={id} className={view === id ? "on" : ""} aria-current={view === id ? "page" : undefined} onClick={() => onView(id)}>
          <Icon size={16} /> {t(key, lang)}
        </button>
      ))}
    </nav>
  );
}
