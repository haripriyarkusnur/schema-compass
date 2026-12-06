import { t } from "../i18n";
import type { Lang } from "../types";
import { IconAlert, IconShield } from "./icons";

export function VerifiedBadge({ verified, lang }: { verified: boolean; lang: Lang }) {
  return verified ? (
    <span className="badge badge-ok">
      <IconShield size={14} />✓ {t("verified", lang)}
    </span>
  ) : (
    <span className="badge badge-warn" title={t("clauseTodo", lang)}>
      <IconAlert size={14} />
      {t("notVerified", lang)}
    </span>
  );
}
