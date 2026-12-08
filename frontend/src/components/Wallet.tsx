import { t, type StringKey } from "../i18n";
import { docState, type HeldDoc } from "../tracker";
import type { DocumentInfo, Lang } from "../types";
import { IconWallet } from "./icons";

/** Documents the family already has (skipped by the plan), with optional expiry dates. */
export function Wallet({
  catalog,
  docs,
  lang,
  onChange,
}: {
  catalog: DocumentInfo[];
  docs: Record<string, HeldDoc>;
  lang: Lang;
  onChange: (next: Record<string, HeldDoc>) => void;
}) {
  if (!catalog.length) return null;
  const set = (id: string, v: HeldDoc | null) => {
    const next = { ...docs };
    if (v) next[id] = v;
    else delete next[id];
    onChange(next);
  };
  return (
    <section className="wallet card" aria-labelledby="wallet-title">
      <h2 id="wallet-title">
        <IconWallet size={20} /> {t("walletTitle", lang)}
      </h2>
      <p className="muted">{t("walletHint", lang)}</p>
      <ul>
        {catalog.map((c) => {
          const held = docs[c.id];
          const st = held ? docState(held) : null;
          return (
            <li key={c.id} className={`wallet-item ${held ? "held" : ""} ${st ? `ds-${st.state}` : ""}`}>
              <label className="wallet-have">
                <input type="checkbox" checked={!!held} onChange={(e) => set(c.id, e.target.checked ? { name: c.name } : null)} />
                <span className="wallet-name">{c.name}</span>
              </label>
              {held && (
                <>
                  <label className="wallet-exp">
                    <span>{t("expiresOn", lang)}</span>
                    <input
                      type="date"
                      value={held.expiresOn ?? ""}
                      onChange={(e) => set(c.id, { ...held, expiresOn: e.target.value || undefined })}
                    />
                  </label>
                  <span className={`pill ds-pill-${st!.state}`}>{t(`doc_${st!.state}` as StringKey, lang)}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
