import { LANGUAGES, t } from "../i18n";
import type { Lang } from "../types";
import { IconCompass, IconMoon, IconSun } from "./icons";

export type Theme = "light" | "dark";

export function LangSwitch({ lang, onLang }: { lang: Lang; onLang: (l: Lang) => void }) {
  return (
    <div className="lang-switch" role="radiogroup" aria-label={t("language", lang)}>
      {LANGUAGES.map((l) => (
        <button key={l.code} role="radio" aria-checked={lang === l.code} className={lang === l.code ? "on" : ""} onClick={() => onLang(l.code)} lang={l.code}>
          {l.label}
        </button>
      ))}
    </div>
  );
}

export function ThemeButton({ lang, theme, onTheme }: { lang: Lang; theme: Theme; onTheme: (x: Theme) => void }) {
  const label = t(theme === "dark" ? "themeLight" : "themeDark", lang);
  return (
    <button className="icon-btn on-dark" onClick={() => onTheme(theme === "dark" ? "light" : "dark")} title={label} aria-label={label}>
      {theme === "dark" ? <IconSun size={18} /> : <IconMoon size={18} />}
    </button>
  );
}

/** Header of the pages outside the app itself: landing, sign in, sign up. */
export function SiteBar({
  lang,
  onLang,
  theme,
  onTheme,
  children,
}: {
  lang: Lang;
  onLang: (l: Lang) => void;
  theme: Theme;
  onTheme: (x: Theme) => void;
  children?: React.ReactNode;
}) {
  return (
    <header className="topbar site-bar">
      <div className="topbar-inner">
        <a className="brand" href="#home">
          <span className="logo" aria-hidden="true">
            <IconCompass size={26} />
          </span>
          <span className="brand-name">{t("appName", lang)}</span>
        </a>
        <div className="controls">
          <LangSwitch lang={lang} onLang={onLang} />
          <ThemeButton lang={lang} theme={theme} onTheme={onTheme} />
          {children}
        </div>
      </div>
    </header>
  );
}
