import { useRef, useState } from "react";
import { t, type StringKey } from "../i18n";
import type { OfflineKB } from "../offline/engine";
import type { Lang } from "../types";
import { AgeDial } from "./AgeDial";
import { IconCheck } from "./icons";

const MIN_PASSWORD = 8;
const POINTS: StringKey[] = ["acPoint1", "acPoint2", "acPoint3"];

/** Which message fits a failed request ("409: ..."). */
export function authError(e: unknown): StringKey {
  const code = /^(\d{3}):/.exec((e as Error)?.message ?? "")?.[1];
  if (code === "401") return "acWrong";
  if (code === "409") return "acExists";
  if (code === "422") return "acCheck";
  if (code === "429") return "acTooMany";
  return "acNoServer";
}

export function AuthView({
  mode,
  lang,
  kb,
  note: asked = false,
  hasAnswers,
  onSignIn,
  onSignUp,
}: {
  mode: "signin" | "signup";
  lang: Lang;
  kb: OfflineKB | null;
  /** they came from a page that needs an account */
  note?: boolean;
  /** answers already on this device will join the account: say so first */
  hasAnswers: boolean;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (name: string, email: string, password: string) => Promise<void>;
}) {
  const isNew = mode === "signup";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: "name" | "email" | "password"; key: StringKey } | null>(null);
  const form = useRef<HTMLFormElement>(null);

  const fail = (field: "name" | "email" | "password", key: StringKey) => {
    setError({ field, key });
    form.current?.querySelector<HTMLInputElement>(`[name="${field}"]`)?.focus();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (isNew && !name.trim()) return fail("name", "acNeedName");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return fail("email", "acNeedEmail");
    if (isNew ? password.length < MIN_PASSWORD : !password) return fail("password", isNew ? "acNeedPassword" : "acCheck");
    setBusy(true);
    setError(null);
    try {
      await (isNew ? onSignUp(name.trim(), email.trim(), password) : onSignIn(email.trim(), password));
    } catch (err) {
      setError({ key: authError(err) });
      setBusy(false);
    }
  };

  const note = (field: "name" | "email" | "password") =>
    error?.field === field && (
      <span className="field-error" id={`auth-${field}-error`} role="alert">
        {t(error.key, lang)}
      </span>
    );
  const invalid = (field: "name" | "email" | "password") =>
    error?.field === field ? { "aria-invalid": true, "aria-describedby": `auth-${field}-error` } : {};

  return (
    <main className="auth">
      <aside className="auth-side">
        <AgeDial kb={kb} lang={lang} still />
        <h2>{t("acSideTitle", lang)}</h2>
        <ul>
          {POINTS.map((k) => (
            <li key={k}>
              <IconCheck size={18} /> {t(k, lang)}
            </li>
          ))}
        </ul>
      </aside>
      <section className="auth-main">
        <form ref={form} onSubmit={(e) => void submit(e)} noValidate>
          <h1>{t(isNew ? "acCreate" : "acSignIn", lang)}</h1>
          <p className="auth-switch">
            {t(isNew ? "acHave" : "acNone", lang)} <a href={isNew ? "#signin" : "#signup"}>{t(isNew ? "acSignIn" : "acCreate", lang)}</a>
          </p>
          {asked && !error && (
            <p className="alert alert-soft" role="status">
              {t("acNeedSignIn", lang)}
            </p>
          )}
          {error && !error.field && (
            <p className="alert alert-error" role="alert">
              {t(error.key, lang)}
            </p>
          )}
          {isNew && (
            <div className="field">
            <label>
              <span>{t("acName", lang)}</span>
              <input name="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} {...invalid("name")} />
            </label>
            {note("name")}
          </div>
          )}
          <div className="field">
          <label>
            <span>{t("acEmail", lang)}</span>
            <input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={254} {...invalid("email")} />
          </label>
          {note("email")}
        </div>
          <div className="auth-password">
            <label>
              <span>{t("acPassword", lang)}</span>
              <input
                name="password"
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isNew ? "new-password" : "current-password"}
                maxLength={128}
                {...invalid("password")}
              />
            </label>
            <button type="button" onClick={() => setShow(!show)} aria-pressed={show}>
              {t(show ? "acHide" : "acShow", lang)}
            </button>
            {note("password")}
          </div>
          <p className="muted small">{t(isNew ? "acPasswordHint" : "acForgot", lang)}</p>
          {hasAnswers && <p className="alert alert-soft">{t("acWillAdd", lang)}</p>}
          <button className="primary auth-submit" disabled={busy}>
            {t(busy ? "acWait" : isNew ? "acCreate" : "acSignIn", lang)}
          </button>
          {isNew && <p className="muted small">{t("acStored", lang)}</p>}
        </form>
      </section>
    </main>
  );
}
