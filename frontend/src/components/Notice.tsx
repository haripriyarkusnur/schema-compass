import { t } from "../i18n";
import type { Lang } from "../types";

/** Persistent data-quality notice, shown on every screen. */
export function Notice({ lang }: { lang: Lang }) {
  return (
    <div className="notice" role="note" aria-label="notice">
      <span aria-hidden="true">⚠️</span> {t("notice", lang)}
    </div>
  );
}
