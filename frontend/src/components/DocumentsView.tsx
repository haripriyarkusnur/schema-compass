import { useEffect, useState } from "react";
import { api } from "../api";
import { t } from "../i18n";
import type { DocumentInfo, Lang, Preflight } from "../types";

interface DocDraft {
  key: number;
  doc_type: string;
  subject: "applicant" | "child";
  text: string;
  name: string;
  dob: string;
  gender: string;
  address: string;
}

const FIELDS = ["name", "dob", "gender", "address"] as const;
let nextKey = 1;
const blank = (doc_type = ""): DocDraft => ({
  key: nextKey++,
  doc_type,
  subject: "applicant",
  text: "",
  name: "",
  dob: "",
  gender: "",
  address: "",
});

export function PreflightFindings({ preflight, lang }: { preflight: Preflight; lang: Lang }) {
  return (
    <section className="findings" aria-live="polite">
      <p className={`verdict ${preflight.ready_to_submit ? "ok" : "bad"}`}>
        {preflight.ready_to_submit ? `✓ ${t("ready", lang)}` : `✗ ${t("notReady", lang)}`}
      </p>
      {preflight.findings.length === 0 ? (
        <p>{t("noFindings", lang)}</p>
      ) : (
        <ul>
          {preflight.findings.map((f, i) => (
            <li key={i} className={`finding sev-${f.severity}`}>
              <strong>{f.severity === "error" ? t("error", lang) : t("warning", lang)}</strong> ({f.code}): {f.message}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DocumentsView({ lang, schemeIds }: { lang: Lang; schemeIds: string[] }) {
  const [catalog, setCatalog] = useState<DocumentInfo[]>([]);
  const [docs, setDocs] = useState<DocDraft[]>([blank("aadhaar"), blank("bank_passbook")]);
  const [result, setResult] = useState<Preflight | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.documents().then((r) => setCatalog(r.documents)).catch(() => setCatalog([]));
  }, []);

  const update = (key: number, patch: Partial<DocDraft>) =>
    setDocs((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const payload = docs.map((d) => {
        const fields = Object.fromEntries(FIELDS.filter((f) => d[f].trim()).map((f) => [f, d[f].trim()]));
        return d.text.trim()
          ? { doc_type: d.doc_type || undefined, subject: d.subject, text: d.text }
          : { doc_type: d.doc_type || "unknown", subject: d.subject, fields };
      });
      const r = await api.preflight(payload, schemeIds);
      setResult(r.preflight);
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="documents">
      {docs.map((d, i) => (
        <fieldset key={d.key} className="doc">
          <legend>
            {i + 1}. {catalog.find((c) => c.id === d.doc_type)?.name ?? d.doc_type ?? ""}
          </legend>
          <div className="grid">
            <label>
              {t("documentType", lang)}
              <select value={d.doc_type} onChange={(e) => update(d.key, { doc_type: e.target.value })}>
                <option value="">-</option>
                {catalog.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("whose", lang)}
              <select value={d.subject} onChange={(e) => update(d.key, { subject: e.target.value as DocDraft["subject"] })}>
                <option value="applicant">{t("applicant", lang)}</option>
                <option value="child">{t("child", lang)}</option>
              </select>
            </label>
          </div>
          <label>
            {t("pasteText", lang)}
            <textarea rows={3} value={d.text} onChange={(e) => update(d.key, { text: e.target.value })} />
          </label>
          <div className="grid">
            {FIELDS.map((f) => (
              <label key={f}>
                {f}
                <input value={d[f]} onChange={(e) => update(d.key, { [f]: e.target.value } as Partial<DocDraft>)} />
              </label>
            ))}
          </div>
          {docs.length > 1 && (
            <button className="link" onClick={() => setDocs((ds) => ds.filter((x) => x.key !== d.key))}>
              {t("removeDocument", lang)}
            </button>
          )}
        </fieldset>
      ))}
      <div className="row">
        <button onClick={() => setDocs((ds) => [...ds, blank()])}>{t("addDocument", lang)}</button>
        <button className="primary" onClick={submit} disabled={busy}>
          {busy ? t("loading", lang) : t("check", lang)}
        </button>
      </div>
      {error && (
        <p className="finding sev-error" role="alert">
          {error}
        </p>
      )}
      {result && <PreflightFindings preflight={result} lang={lang} />}
    </div>
  );
}
