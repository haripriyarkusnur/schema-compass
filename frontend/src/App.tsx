import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { ChatView, type ChatMessage } from "./components/ChatView";
import { DocumentsView } from "./components/DocumentsView";
import { FixView } from "./components/FixView";
import { IconChat, IconCompass, IconFile, IconList, IconRefresh, IconRoute, IconTool } from "./components/icons";
import { Notice } from "./components/Notice";
import { PlanView } from "./components/PlanView";
import { ResultsView } from "./components/ResultsView";
import { LANGUAGES, t } from "./i18n";
import type { ChatResponse, Lang, Plan } from "./types";

type Tab = "chat" | "results" | "plan" | "documents" | "fix";
const TABS: { id: Tab; key: "tabChat" | "tabResults" | "tabPlan" | "tabDocuments" | "tabFix"; Icon: typeof IconChat }[] = [
  { id: "chat", key: "tabChat", Icon: IconChat },
  { id: "results", key: "tabResults", Icon: IconList },
  { id: "plan", key: "tabPlan", Icon: IconRoute },
  { id: "documents", key: "tabDocuments", Icon: IconFile },
  { id: "fix", key: "tabFix", Icon: IconTool },
];

function newSessionId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function useStored<T>(key: string, initial: () => T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial();
    } catch {
      return initial();
    }
  });
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue] as const;
}

/** Tab state mirrored in the URL hash, so reload and the back button work. */
function useHashTab(): [Tab, (t: Tab) => void] {
  const read = (): Tab => {
    const h = window.location.hash.replace("#", "") as Tab;
    return TABS.some((x) => x.id === h) ? h : "chat";
  };
  const [tab, setTab] = useState<Tab>(read);
  useEffect(() => {
    const onHash = () => setTab(read());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const go = (next: Tab) => {
    if (next !== tab) window.location.hash = next;
    setTab(next);
    window.scrollTo?.({ top: 0 });
  };
  return [tab, go];
}

export default function App() {
  const [lang, setLang] = useStored<Lang>("sc-lang", () => "en");
  const [sessionId, setSessionId] = useStored<string>("sc-session", newSessionId);
  const [messages, setMessages] = useStored<ChatMessage[]>("sc-messages", () => []);
  const [last, setLast] = useStored<ChatResponse | null>("sc-last", () => null);
  const [plan, setPlan] = useState<Plan | null>(last?.plan ?? null);
  const [tab, setTab] = useHashTab();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const send = useCallback(
    async (message: string, answers: Record<string, unknown> = {}) => {
      setBusy(true);
      setError(null);
      if (message) setMessages((m) => [...m, { role: "user", content: message }]);
      try {
        const res = await api.chat(sessionId, message, lang, answers);
        setLast(res);
        if (res.plan) setPlan(res.plan);
        setMessages((m) => [...m, { role: "assistant", content: res.reply }]);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [sessionId, lang, setLast, setMessages],
  );

  const answer = (field: string, value: unknown) => {
    const shown = typeof value === "boolean" ? t(value ? "yes" : "no", lang) : String(value);
    setMessages((m) => [...m, { role: "user", content: shown }]);
    void send("", { [field]: value });
  };

  const eligibleIds = last?.results?.eligible.map((d) => d.scheme_id) ?? [];

  const makePlan = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.plan(eligibleIds, last?.held_documents ?? []);
      setPlan(r.plan);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const startOver = () => {
    setSessionId(newSessionId());
    setMessages([]);
    setLast(null);
    setPlan(null);
    setTab("chat");
  };

  // First visit / new session: greet in the chosen language (once, even under StrictMode).
  const greeted = useRef<string | null>(null);
  useEffect(() => {
    if (messages.length === 0 && greeted.current !== sessionId) {
      greeted.current = sessionId;
      void send("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const badge = (id: Tab) =>
    id === "results" && last?.results ? last.results.eligible.length : id === "plan" && plan ? plan.steps.length : 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="logo" aria-hidden="true">
              <IconCompass size={26} />
            </span>
            <div>
              <h1>{t("appName", lang)}</h1>
              <p className="tagline">{t("tagline", lang)}</p>
            </div>
          </div>
          <div className="controls">
            <div className="lang-switch" role="radiogroup" aria-label={t("language", lang)}>
              {LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  role="radio"
                  aria-checked={lang === l.code}
                  className={lang === l.code ? "on" : ""}
                  onClick={() => setLang(l.code)}
                  lang={l.code}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <button className="icon-btn on-dark" onClick={startOver} title={t("startOver", lang)} aria-label={t("startOver", lang)}>
              <IconRefresh size={18} />
            </button>
          </div>
        </div>
        <nav className="tabs" aria-label="sections">
          {TABS.map(({ id, key, Icon }) => (
            <button
              key={id}
              className={tab === id ? "active" : ""}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => setTab(id)}
            >
              <Icon size={20} />
              {id === "fix" ? (
                <>
                  <span className="tab-label">{t(key, lang)}</span>
                  <span className="tab-label-short">{t("tabFixShort", lang)}</span>
                </>
              ) : (
                <span>{t(key, lang)}</span>
              )}
              {badge(id) > 0 && <span className="tab-badge">{badge(id)}</span>}
            </button>
          ))}
        </nav>
      </header>
      <Notice lang={lang} />
      <main className={`view view-${tab}`}>
        {error && (
          <p className="alert alert-error" role="alert">
            {error}
          </p>
        )}
        {tab === "chat" && (
          <ChatView
            messages={messages}
            questions={last?.questions ?? []}
            lang={lang}
            busy={busy}
            onSend={(m) => void send(m)}
            onAnswer={answer}
            results={last?.results ?? null}
            onOpenResults={() => setTab("results")}
            notice={t("notice", lang)}
          />
        )}
        {tab === "results" && <ResultsView results={last?.results ?? null} nearMisses={last?.near_misses} deadlines={last?.deadlines} lang={lang} />}
        {tab === "plan" && (
          <PlanView
            plan={plan}
            lang={lang}
            onMakePlan={makePlan}
            canPlan={eligibleIds.length > 0}
            busy={busy}
            deadlines={last?.deadlines}
          />
        )}
        {tab === "documents" && <DocumentsView lang={lang} schemeIds={eligibleIds} />}
        {tab === "fix" && <FixView lang={lang} />}
      </main>
    </div>
  );
}
