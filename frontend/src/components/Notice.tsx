import { t } from "../i18n";
import type { Lang } from "../types";
import { IconInfo } from "./icons";

/** Persistent data-quality notice, shown on every screen. */
export function Notice({ lang }: { lang: Lang }) {
  return (
    <div className="notice" role="note" aria-label="notice">
      <IconInfo size={18} />
      <span>{t("notice", lang)}</span>
    </div>
  );
}
