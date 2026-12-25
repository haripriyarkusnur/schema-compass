import { useEffect, useMemo, useState } from "react";
import { tr } from "../dataText";
import { t, type StringKey } from "../i18n";
import { BLANK, LETTER_KINDS, buildLetter, defaultTo, kindLabel, type LetterInput, type LetterKind } from "../letters";
import type { BChannel } from "../offline/types";
import { today, type Application } from "../tracker";
import type { Lang } from "../types";
import { IconCheck, IconCopy, IconInfo, IconLink, IconMail, IconPhone, IconPrinter, IconShare } from "./icons";
import { PrintPortal } from "./Printable";

export interface LetterPrefill {
  kind?: LetterKind;
  scheme?: string;
  reference?: string;
  appliedOn?: string;
  details?: string;
}

type Sender = Pick<LetterInput, "name" | "address" | "phone" | "place">;
const NO_SENDER: Sender = { name: "", address: "", phone: "", place: "" };

function readSender(key: string): Sender {
  try {
    return { ...NO_SENDER, ...(JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<Sender>) };
  } catch {
    return NO_SENDER;
  }
}

/** A complaint / grievance letter from fixed templates (works offline). Nothing is
 * invented: empty fields print as blanks to fill by hand. */
export function LetterView({
  lang,
  prefill,
  applications,
  channels,
  senderKey,
}: {
  lang: Lang;
  prefill?: LetterPrefill | null;
  applications?: Record<string, Application>;
  channels: BChannel[];
  senderKey: string;
}) {
  const [sender, setSender] = useState<Sender>(() => readSender(senderKey));
  const [f, setF] = useState<Omit<LetterInput, keyof Sender>>(() => ({
    kind: prefill?.kind ?? "payment_not_received",
    to: "",
    scheme: prefill?.scheme ?? "",
    reference: prefill?.reference ?? "",
    appliedOn: prefill?.appliedOn ?? "",
    amount: "",
    details: prefill?.details ?? "",
    date: today(),
  }));
  const [printing, setPrinting] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(senderKey, JSON.stringify(sender));
    } catch {
      /* ignore */
    }
  }, [senderKey, sender]);

  const scheme = tr(f.scheme, lang);
  const input: LetterInput = { ...f, ...sender, scheme };
  const letter = useMemo(() => buildLetter(input, lang), [JSON.stringify(input), lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const where = channels.filter((c) => c.use_for.includes(f.kind));
  const apps = Object.values(applications ?? {});

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setS = (k: keyof Sender) => (e: { target: { value: string } }) => setSender((x) => ({ ...x, [k]: e.target.value }));

  const fromApp = (id: string) => {
    const a = applications?.[id];
    if (!a) return;
    setF((x) => ({
      ...x,
      scheme: a.scheme_name,
      reference: a.reference ?? "",
      appliedOn: a.appliedOn,
      kind: a.status === "rejected" ? "application_rejected" : a.status === "approved" ? "payment_not_received" : x.kind,
    }));
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(letter.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: letter.subject, text: letter.text });
      } catch {
        /* cancelled */
      }
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(letter.text)}`, "_blank", "noopener");
    }
  };

  const showAmount = f.kind === "payment_not_received" || f.kind === "bribe_demanded" || f.kind === "fraud";
  const field = (k: StringKey, el: JSX.Element, wide = false) => (
    <label className={wide ? "wide" : undefined}>
      {t(k, lang)}
      {el}
    </label>
  );

  return (
    <div className="letter">
      <div className="hero-card">
        <div className="hero-icon">
          <IconMail size={26} />
        </div>
        <div className="hero-text">
          <h2>{t("letterTitle", lang)}</h2>
          <p>{t("letterHint", lang)}</p>
        </div>
      </div>

      <div className="letter-grid">
        <form className="card letter-form" onSubmit={(e) => e.preventDefault()}>
          <fieldset className="letter-kinds">
            <legend>{t("letterKind", lang)}</legend>
            {LETTER_KINDS.map((k) => (
              <label key={k} className={`kind-option ${f.kind === k ? "on" : ""}`}>
                <input type="radio" name="kind" value={k} checked={f.kind === k} onChange={() => setF((x) => ({ ...x, kind: k }))} />
                {kindLabel(k, lang)}
              </label>
            ))}
          </fieldset>

          {apps.length > 0 && (
            <label className="fix-field">
              <span>{t("letterFrom", lang)}</span>
              <select defaultValue="" onChange={(e) => fromApp(e.target.value)}>
                <option value="">{t("letterChoose", lang)}</option>
                {apps.map((a) => (
                  <option key={a.scheme_id} value={a.scheme_id}>
                    {a.scheme_name}
                    {a.reference ? ` (${a.reference})` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="fields">
            {field("lf_scheme", <input value={scheme} onChange={set("scheme")} />)}
            {f.kind !== "fraud" && field("lf_reference", <input value={f.reference} onChange={set("reference")} />)}
            {f.kind !== "fraud" && field("lf_appliedOn", <input type="date" value={f.appliedOn} onChange={set("appliedOn")} />)}
            {showAmount && field("lf_amount", <input inputMode="numeric" value={f.amount} onChange={set("amount")} />)}
            {field("lf_details", <textarea rows={3} value={f.details} onChange={set("details")} maxLength={1500} />, true)}
            {field("lf_to", <input value={f.to} placeholder={defaultTo(f.kind, lang, scheme || BLANK)} onChange={set("to")} />, true)}
            {field("lf_name", <input value={sender.name} onChange={setS("name")} autoComplete="name" />)}
            {field("lf_phone", <input type="tel" value={sender.phone} onChange={setS("phone")} autoComplete="tel" />)}
            {field("lf_address", <textarea rows={2} value={sender.address} onChange={setS("address")} />, true)}
            {field("lf_place", <input value={sender.place} onChange={setS("place")} />)}
          </div>
        </form>

        <section className="card letter-preview" aria-label={t("letterPreview", lang)}>
          <h3>{t("letterPreview", lang)}</h3>
          <div className="letter-paper" lang={lang}>
            {letter.blocks.map((b, i) => (
              <p key={i} className={i === 1 ? "letter-subject" : undefined}>
                {b}
              </p>
            ))}
          </div>
          {letter.blanks > 0 && (
            <p className="letter-blanks">
              <IconInfo size={14} /> {t("letterBlanks", lang, { n: letter.blanks })}
            </p>
          )}
          <div className="actions">
            <button type="button" onClick={() => void copy()}>
              {copied ? <IconCheck size={18} /> : <IconCopy size={18} />} {t(copied ? "letterCopied" : "letterCopy", lang)}
            </button>
            <button type="button" onClick={() => void share()}>
              <IconShare size={18} /> {t("letterShare", lang)}
            </button>
            <button type="button" className="primary" onClick={() => setPrinting(true)}>
              <IconPrinter size={18} /> {t("letterPrint", lang)}
            </button>
          </div>
        </section>
      </div>

      <div className="card letter-where">
        <h3>{t("letterWhere", lang)}</h3>
        <p className="muted">{t("letterKeepCopy", lang)}</p>
        {where.map((c) => (
          <div key={c.id} className="channel">
            <strong>{c.name[lang] || c.name.en}</strong>
            <p>{c.how[lang] || c.how.en}</p>
            <div className="channel-actions">
              {c.phone && (
                <a className="btn" href={`tel:${c.phone}`}>
                  <IconPhone size={16} /> {c.phone}
                </a>
              )}
              {c.url && (
                <a className="btn" href={c.url} target="_blank" rel="noopener noreferrer">
                  <IconLink size={16} /> {new URL(c.url).host}
                </a>
              )}
            </div>
          </div>
        ))}
      </div>

      <p className="footnote">
        <IconInfo size={14} /> {t("notice", lang)}
      </p>

      {printing && (
        <PrintPortal auto onDone={() => setPrinting(false)} className="letter-print">
          <div className="letter-paper" lang={lang}>
            {letter.blocks.map((b, i) => (
              <p key={i} className={i === 1 ? "letter-subject" : undefined}>
                {b}
              </p>
            ))}
          </div>
        </PrintPortal>
      )}
    </div>
  );
}
