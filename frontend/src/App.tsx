import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { ChatView, type ChatMessage } from "./components/ChatView";
import { DocumentsView } from "./components/DocumentsView";
import { Notice } from "./components/Notice";
import { PlanView } from "./components/PlanView";
import { ResultsView } from "./components/ResultsView";
import { LANGUAGES, t } from "./i18n";
import type { ChatResponse, Lang, Plan } from "./types";

type Tab = "chat" | "results" | "plan" | "documents";
const TABS: { id: Tab; key: "tabChat" | "tabResults" | "tabPlan" | "tabDocuments" }[] = [
  { id: "chat", key: "tabChat" },
  { id: "results", key: "tabResults" },
  { id: "plan", key: "tabPlan" },
  { id: "documents", key: "tabDocuments" },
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

export default function App() {
  const [lang, setLang] = useStored<Lang>("sc-lang", () => "en");
  const [sessionId, setSessionId] = useStored<string>("sc-session", newSessionId);
  const [messages, setMessages] = useStored<ChatMessage[]>("sc-messages", () => []);
  const [last, setLast] = useStored<ChatResponse | null>("sc-last", () => null);
  const [plan, setPlan] = useState<Plan | null>(last?.plan ?? null);
  const [tab, setTab] = useState<Tab>("chat");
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

  return (
    <div className="app">
      <header className="topbar">
        <h1>{t("appName", lang)}</h1>
        <div className="controls">
          <label>
            <span className="visually-hidden">{t("language", lang)}</span>
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label={t("language", lang)}>
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <button className="link" onClick={startOver}>
            {t("startOver", lang)}
          </button>
        </div>
      </header>
      <Notice lang={lang} />
      <nav className="tabs" aria-label="sections">
        {TABS.map((tb) => (
          <button
            key={tb.id}
            className={tab === tb.id ? "active" : ""}
            aria-current={tab === tb.id ? "page" : undefined}
            onClick={() => setTab(tb.id)}
          >
            {t(tb.key, lang)}
            {tb.id === "results" && last?.results ? ` (${last.results.eligible.length})` : ""}
          </button>
        ))}
      </nav>
      <main>
        {error && (
          <p className="finding sev-error" role="alert">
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
          />
        )}
        {tab === "results" && <ResultsView results={last?.results ?? null} nearMisses={last?.near_misses} lang={lang} />}
        {tab === "plan" && (
          <PlanView plan={plan} lang={lang} onMakePlan={makePlan} canPlan={eligibleIds.length > 0} busy={busy} />
        )}
        {tab === "documents" && <DocumentsView lang={lang} schemeIds={eligibleIds} />}
      </main>
    </div>
  );
}
