import { t } from "../i18n";
import type { Lang } from "../types";

export function VerifiedBadge({ verified, lang }: { verified: boolean; lang: Lang }) {
  return (
    <span className={`badge ${verified ? "badge-ok" : "badge-warn"}`}>
      {verified ? `✓ ${t("verified", lang)}` : `! ${t("notVerified", lang)}`}
    </span>
  );
}
