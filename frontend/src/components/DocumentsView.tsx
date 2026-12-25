import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { errorText, localize, sentence } from "../dataText";
import { t, type StringKey } from "../i18n";
import type { HeldDoc } from "../tracker";
import type { DocumentInfo, Lang, Preflight } from "../types";
import { Wallet } from "./Wallet";
import { IconAlert, IconCamera, IconCheck, IconFile, IconInfo, IconPlus, IconShield, IconSparkle, IconTrash, IconX } from "./icons";

interface DocDraft {
  key: number;
  doc_type: string;
  subject: "applicant" | "child";
  text: string;
  name: string;
  dob: string;
  gender: string;
  address: string;
  scan?: { busy: boolean; error?: string; dropped?: string[]; transcript?: string };
}

/** Shrink a photo to at most `max` px on its longest side, as JPEG base64 (no data: prefix). */
export async function photoToJpegBase64(file: File, max = 1600): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("not an image"));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}

const FIELDS = ["name", "dob", "gender", "address"] as const;
const FIELD_LABEL: Record<(typeof FIELDS)[number], StringKey> = {
  name: "fieldName",
  dob: "fieldDob",
  gender: "fieldGender",
  address: "fieldAddress",
};
const PLACEHOLDER: Record<(typeof FIELDS)[number], Record<Lang, string>> = {
  name: { en: "Ravi Kumar", hi: "रवि कुमार", kn: "ರವಿ ಕುಮಾರ್" },
  dob: { en: "14/03/1988", hi: "14/03/1988", kn: "14/03/1988" },
  gender: { en: "Male", hi: "पुरुष", kn: "ಪುರುಷ" },
  address: { en: "12 MG Road, Mysuru", hi: "12 एमजी रोड, मैसूरु", kn: "12 ಎಂಜಿ ರಸ್ತೆ, ಮೈಸೂರು" },
};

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
      <div className={`verdict ${preflight.ready_to_submit ? "ok" : "bad"}`}>
        <span className="verdict-icon" aria-hidden="true">
          {preflight.ready_to_submit ? <IconCheck size={22} strokeWidth={3} /> : <IconX size={22} strokeWidth={3} />}
        </span>
        <p>{preflight.ready_to_submit ? t("ready", lang) : t("notReady", lang)}</p>
      </div>
      {preflight.findings.length === 0 ? (
        <p className="muted">{t("noFindings", lang)}</p>
      ) : (
        <ul>
          {preflight.findings.map((f, i) => (
            <li key={i} className={`finding sev-${f.severity}`}>
              {f.severity === "error" ? <IconX size={18} strokeWidth={3} /> : <IconAlert size={18} />}
              <div>
                <strong>{f.severity === "error" ? t("error", lang) : t("warning", lang)}</strong>
                <p>{sentence(f.message, lang)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DocumentsView({
  lang,
  schemeIds,
  wallet,
  onWallet,
  aiOn = false,
}: {
  lang: Lang;
  schemeIds: string[];
  wallet?: Record<string, HeldDoc>;
  onWallet?: (next: Record<string, HeldDoc>) => void;
  aiOn?: boolean;
}) {
  const [rawCatalog, setCatalog] = useState<DocumentInfo[]>([]);
  const catalog = useMemo(() => localize(rawCatalog, lang), [rawCatalog, lang]);
  const [docs, setDocs] = useState<DocDraft[]>([blank("aadhaar"), blank("bank_passbook")]);
  const [result, setResult] = useState<Preflight | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .documents()
      .then((r) => setCatalog(r.documents))
      .catch(() => setCatalog([]));
  }, []);

  const update = (key: number, patch: Partial<DocDraft>) =>
    setDocs((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  // Read a document photo with AI and fill the form for the person to check.
  const scan = async (d: DocDraft, file: File) => {
    update(d.key, { scan: { busy: true } });
    try {
      const b64 = await photoToJpegBase64(file);
      const r = await api.scan(b64, "image/jpeg", d.doc_type || undefined);
      update(d.key, {
        doc_type: r.doc_type !== "unknown" ? r.doc_type : d.doc_type,
        subject: r.subject === "child" ? "child" : "applicant",
        name: r.fields.name ?? "",
        dob: r.fields.dob ?? "",
        gender: r.fields.gender ?? "",
        address: r.fields.address ?? "",
        scan: { busy: false, dropped: r.dropped, transcript: r.transcript },
      });
    } catch (e) {
      update(d.key, { scan: { busy: false, error: (e as Error).message } });
    }
  };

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
      <div className="hero-card">
        <div className="hero-icon">
          <IconShield size={26} />
        </div>
        <div className="hero-text">
          <h2>{t("tabDocuments", lang)}</h2>
          <p>{t("docsHint", lang)}</p>
        </div>
      </div>

      {onWallet && <Wallet catalog={catalog} docs={wallet ?? {}} lang={lang} onChange={onWallet} />}

      <div className="doc-grid">
        {docs.map((d, i) => (
          <fieldset key={d.key} className="doc card">
            <legend className="visually-hidden">
              {i + 1}. {catalog.find((c) => c.id === d.doc_type)?.name ?? d.doc_type}
            </legend>
            <div className="doc-head">
              <span className="doc-icon" aria-hidden="true">
                <IconFile size={18} />
              </span>
              <select
                aria-label={t("documentType", lang)}
                value={d.doc_type}
                onChange={(e) => update(d.key, { doc_type: e.target.value })}
              >
                <option value="">{t("documentType", lang)}</option>
                {catalog.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {docs.length > 1 && (
                <button
                  className="icon-btn"
                  aria-label={t("removeDocument", lang)}
                  title={t("removeDocument", lang)}
                  onClick={() => setDocs((ds) => ds.filter((x) => x.key !== d.key))}
                >
                  <IconTrash size={18} />
                </button>
              )}
            </div>
            {aiOn && (
              <div className="scan">
                <label className={`ai-btn scan-btn ${d.scan?.busy ? "busy" : ""}`}>
                  <IconCamera size={16} /> {d.scan?.busy ? t("scanning", lang) : t("scanPhoto", lang)}
                  <span className="ai-tag">{t("aiBadge", lang)}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="visually-hidden"
                    disabled={d.scan?.busy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void scan(d, f);
                    }}
                  />
                </label>
                {!d.scan && <p className="ai-hint">{t("scanPrivacy", lang)}</p>}
                {d.scan?.error && (
                  <p className="alert alert-error" role="alert">
                    <IconAlert size={16} /> {errorText(d.scan.error, lang)}
                  </p>
                )}
                {d.scan?.transcript !== undefined && !d.scan.busy && (
                  <div className="scan-done" role="status">
                    <p>
                      <IconSparkle size={14} /> {t("scanDone", lang)}
                    </p>
                    {!!d.scan.dropped?.length && (
                      <p className="muted">
                        {t("scanDropped", lang, {
                          fields: d.scan.dropped.map((f) => t(FIELD_LABEL[f as (typeof FIELDS)[number]] ?? "fieldName", lang)).join(", "),
                        })}
                      </p>
                    )}
                    <details>
                      <summary>{t("scanTranscript", lang)}</summary>
                      <pre>{d.scan.transcript}</pre>
                    </details>
                  </div>
                )}
              </div>
            )}
            <div className="segmented" role="radiogroup" aria-label={t("whose", lang)}>
              {(["applicant", "child"] as const).map((s) => (
                <button
                  key={s}
                  role="radio"
                  aria-checked={d.subject === s}
                  className={d.subject === s ? "on" : ""}
                  onClick={() => update(d.key, { subject: s })}
                >
                  {t(s, lang)}
                </button>
              ))}
            </div>
            <div className="fields">
              {FIELDS.map((f) => (
                <label key={f} className={f === "address" ? "wide" : ""}>
                  <span>{t(FIELD_LABEL[f], lang)}</span>
                  <input
                    value={d[f]}
                    placeholder={PLACEHOLDER[f][lang]}
                    onChange={(e) => update(d.key, { [f]: e.target.value } as Partial<DocDraft>)}
                  />
                </label>
              ))}
            </div>
            <details className="paste">
              <summary>
                <IconInfo size={15} /> {t("pasteText", lang)}
              </summary>
              <textarea rows={3} value={d.text} onChange={(e) => update(d.key, { text: e.target.value })} />
            </details>
          </fieldset>
        ))}
      </div>

      <div className="actions">
        <button className="ghost" onClick={() => setDocs((ds) => [...ds, blank()])}>
          <IconPlus size={18} /> {t("addDocument", lang)}
        </button>
        <button className="primary" onClick={submit} disabled={busy}>
          <IconShield size={18} /> {busy ? t("loading", lang) : t("check", lang)}
        </button>
      </div>
      {error && (
        <p className="alert alert-error" role="alert">
          <IconAlert size={18} /> {errorText(error, lang)}
        </p>
      )}
      {result && <PreflightFindings preflight={result} lang={lang} />}
    </div>
  );
}
