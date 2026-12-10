import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { AIConfirm } from "./components/AIConfirm";
import { ChatView } from "./components/ChatView";
import { Welcome } from "./components/Welcome";
import { DocumentsView } from "./components/DocumentsView";
import { FamiliesView } from "./components/FamiliesView";
import { FixView } from "./components/FixView";
import { HelpNav, type HelpView } from "./components/HelpNav";
import { LetterView, type LetterPrefill } from "./components/LetterView";
import { ScamView } from "./components/ScamView";
import { HouseholdCta, HouseholdView } from "./components/HouseholdView";
import {
  IconChat,
  IconCompass,
  IconFile,
  IconList,
  IconMoon,
  IconRefresh,
  IconRoute,
  IconSun,
  IconTool,
  IconUsers,
  IconWifiOff,
} from "./components/icons";
import { Notice } from "./components/Notice";
import { PlanView } from "./components/PlanView";
import { ResultsView } from "./components/ResultsView";
import { checkedKey, newId, useFamilies } from "./families";
import { reminders as remindersFor, usableDocuments } from "./tracker";
import { LANGUAGES, t } from "./i18n";
import { offlineChat } from "./offline/chat";
import { isNetworkError, useOffline } from "./offline/store";
import type { Lang, Proposal } from "./types";

type Tab = "chat" | "results" | "plan" | "documents" | "fix";
type View = Tab | "families" | "household" | "scam" | "letter";
const HELP: View[] = ["fix", "scam", "letter"];
const TABS: { id: Tab; key: "tabChat" | "tabResults" | "tabPlan" | "tabDocuments" | "tabFix"; Icon: typeof IconChat }[] = [
  { id: "chat", key: "tabChat", Icon: IconChat },
  { id: "results", key: "tabResults", Icon: IconList },
  { id: "plan", key: "tabPlan", Icon: IconRoute },
  { id: "documents", key: "tabDocuments", Icon: IconFile },
  { id: "fix", key: "tabFix", Icon: IconTool },
];
const VIEWS: View[] = [...TABS.map((x) => x.id), "families", "household", "scam", "letter"];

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

/** The hash is "#view" or "#view?key=value" (e.g. "#letter?app=pm_kisan"). */
function readHash(): { view: View; params: URLSearchParams } {
  const [v, q = ""] = window.location.hash.replace("#", "").split("?");
  return { view: VIEWS.includes(v as View) ? (v as View) : "chat", params: new URLSearchParams(q) };
}

/** View state mirrored in the URL hash, so reload and the back button work. */
function useHashView(): [View, (v: View) => void, URLSearchParams] {
  const read = (): View => readHash().view;
  const [view, setView] = useState<View>(read);
  const [params, setParams] = useState(() => readHash().params);
  useEffect(() => {
    const onHash = () => {
      setView(read());
      setParams(readHash().params);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const go = (next: View) => {
    if (next !== view || window.location.hash.includes("?")) window.location.hash = next;
    setView(next);
    setParams(new URLSearchParams());
    window.scrollTo?.({ top: 0 });
  };
  return [view, go, params];
}

export default function App() {
  const [lang, setLang] = useStored<Lang>("sc-lang", () => "en");
  const [theme, setTheme] = useStored<"light" | "dark">("sc-theme", () =>
    window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light",
  );
  const fam = useFamilies(t("me", lang));
  const { active, update } = fam;
  const last = active.last;
  const plan = active.plan;
  const [view, setView, hashParams] = useHashView();
  const off = useOffline();
  const [letterPrefill, setLetterPrefill] = useState<LetterPrefill | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiOn, setAiOn] = useState(false);
  const [proposal, setProposal] = useState<{ familyId: string; items: Proposal[] } | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // AI features that need a model are shown only when the backend has one configured.
  useEffect(() => {
    api
      .health()
      .then((h) => setAiOn(!!h.llm_configured))
      .catch(() => setAiOn(false));
  }, []);

  // Replies are written to the family that asked, even if the helper switched meanwhile.
  const send = useCallback(
    async (message: string, answers: Record<string, unknown> = {}, echo = true) => {
      const { id, sessionId } = active;
      setBusy(true);
      setError(null);
      if (message && echo) update(id, (f) => ({ messages: [...f.messages, { role: "user", content: message }] }));
      // No connection: decide on this device with the saved rules; answers wait to be sent.
      const local = () => {
        const kb = off.kb!;
        update(id, (f) => {
          const r = offlineChat(kb, f.last, sessionId, message, answers, lang, t("notice", lang));
          const pending = { ...(f.pendingSync ?? {}), ...r.accepted };
          return {
            last: r.response,
            pendingSync: Object.keys(pending).length ? pending : undefined,
            messages: [...f.messages, { role: "assistant", content: r.response.reply }],
          };
        });
      };
      try {
        if (!off.online && off.kb) return local();
        const res = await api.chat(sessionId, message, lang, answers);
        update(id, (f) => ({
          last: res,
          plan: res.plan ?? f.plan,
          messages: [...f.messages, { role: "assistant", content: res.reply }],
        }));
      } catch (e) {
        if (isNetworkError(e) && off.kb) {
          off.setOnline(false);
          local();
        } else setError(isNetworkError(e) ? t("offlineNoBundle", lang) : (e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [active, lang, update, off],
  );

  // Back online: send each family's offline answers to its server session (once).
  const syncing = useRef(new Set<string>());
  useEffect(() => {
    if (!off.online) return;
    for (const f of fam.families) {
      if (!f.pendingSync || syncing.current.has(f.id)) continue;
      const sent = f.pendingSync;
      syncing.current.add(f.id);
      api
        .chat(f.sessionId, "", lang, sent)
        .then((res) =>
          update(f.id, (cur) => ({
            last: res,
            plan: res.plan ?? cur.plan,
            pendingSync: cur.pendingSync === sent ? undefined : cur.pendingSync,
          })),
        )
        .catch((e) => {
          if (isNetworkError(e)) off.setOnline(false);
        })
        .finally(() => syncing.current.delete(f.id));
    }
  }, [off.online, fam.families, lang, update, off.setOnline]); // eslint-disable-line react-hooks/exhaustive-deps

  // Typed text: with a model, show what was understood and let the person confirm it first.
  const submit = async (message: string) => {
    if (!aiOn || !off.online) return void send(message);
    const { id } = active;
    update(id, (f) => ({ messages: [...f.messages, { role: "user", content: message }] }));
    setBusy(true);
    setError(null);
    try {
      const u = await api.understand(message, lang, (last?.questions ?? []).map((q) => q.field));
      if (u.intent === "eligibility" && u.proposals.length) {
        setProposal({ familyId: id, items: u.proposals });
        setBusy(false);
        return;
      }
    } catch {
      /* fall back to the normal conversation */
    }
    setBusy(false);
    void send(message, {}, false);
  };

  const answer = (field: string, value: unknown) => {
    const shown = typeof value === "boolean" ? t(value ? "yes" : "no", lang) : String(value);
    update(active.id, (f) => ({ messages: [...f.messages, { role: "user", content: shown }] }));
    void send("", { [field]: value });
  };

  const eligibleIds = last?.results?.eligible.map((d) => d.scheme_id) ?? [];
  const heldDocs = [...new Set([...(last?.held_documents ?? []), ...usableDocuments(active.documents)])];
  const due = remindersFor(active.applications, active.documents);

  const makePlan = async () => {
    const { id } = active;
    if (!off.online) return setError(t("offlinePlan", lang));
    setBusy(true);
    setError(null);
    try {
      const r = await api.plan(eligibleIds, heldDocs);
      update(id, () => ({ plan: r.plan }));
    } catch (e) {
      if (isNetworkError(e)) off.setOnline(false);
      setError(isNetworkError(e) ? t("offlinePlan", lang) : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // Letters opened from a reminder or tracker link ("#letter?app=<scheme id>").
  const appParam = hashParams.get("app");
  useEffect(() => {
    if (view !== "letter" || !appParam) return;
    const a = active.applications?.[appParam];
    if (a)
      setLetterPrefill({
        kind: a.status === "rejected" ? "application_rejected" : a.status === "approved" ? "payment_not_received" : "application_pending",
        scheme: a.scheme_name,
        reference: a.reference,
        appliedOn: a.appliedOn,
      });
  }, [view, appParam, active.applications]);

  const startOver = () => {
    localStorage.removeItem(checkedKey(active.sessionId));
    update(active.id, () => ({ sessionId: newId(), messages: [], last: null, plan: null }));
    setView("chat");
  };

  // New family / new session: greet in the chosen language (once, even under StrictMode).
  const greeted = useRef<string | null>(null);
  useEffect(() => {
    if (active.messages.length === 0 && greeted.current !== active.sessionId) {
      greeted.current = active.sessionId;
      void send("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active.sessionId]);

  const badge = (id: Tab) =>
    id === "results" && last?.results
      ? last.results.eligible.length
      : id === "plan" && due.length
        ? due.length
        : id === "plan" && plan
          ? plan.steps.length
          : 0;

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
            <button
              className={`family-pill ${view === "families" ? "on" : ""}`}
              onClick={() => setView("families")}
              title={t("families", lang)}
              aria-label={`${t("families", lang)}: ${active.label}`}
            >
              <IconUsers size={16} />
              <span className="family-name">{active.label}</span>
              {fam.families.length > 1 && <span className="family-count">{fam.families.length}</span>}
            </button>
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
            <button
              className="icon-btn on-dark"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              title={t(theme === "dark" ? "themeLight" : "themeDark", lang)}
              aria-label={t(theme === "dark" ? "themeLight" : "themeDark", lang)}
            >
              {theme === "dark" ? <IconSun size={18} /> : <IconMoon size={18} />}
            </button>
            <button className="icon-btn on-dark" onClick={startOver} title={t("startOver", lang)} aria-label={t("startOver", lang)}>
              <IconRefresh size={18} />
            </button>
          </div>
        </div>
        <nav className="tabs" aria-label="sections">
          {TABS.map(({ id, key, Icon }) => (
            <button
              key={id}
              className={view === id || (id === "fix" && HELP.includes(view)) ? "active" : ""}
              aria-current={view === id || (id === "fix" && HELP.includes(view)) ? "page" : undefined}
              onClick={() => setView(id)}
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
              {badge(id) > 0 && (
                <span className={`tab-badge ${id === "plan" && due.length ? "badge-alert" : ""}`}>{badge(id)}</span>
              )}
            </button>
          ))}
        </nav>
      </header>
      <Notice lang={lang} />
      {!off.online && (
        <div className="offline-banner" role="status">
          <IconWifiOff size={18} />
          <span>
            {t(off.kb ? "offlineBanner" : "offlineNoBundle", lang)}
            {active.pendingSync && ` ${t("offlinePending", lang, { n: Object.keys(active.pendingSync).length })}`}
          </span>
        </div>
      )}
      <main className={`view view-${view}`}>
        {error && (
          <p className="alert alert-error" role="alert">
            {error}
          </p>
        )}
        {view === "chat" && (
          <ChatView
            messages={active.messages}
            questions={last?.questions ?? []}
            lang={lang}
            busy={busy}
            onSend={(m) => void submit(m)}
            onAnswer={answer}
            results={last?.results ?? null}
            onOpenResults={() => setView("results")}
            notice={t("notice", lang)}
            welcome={
              <Welcome
                lang={lang}
                onHousehold={() => setView("household")}
                onQuickStart={(label, answers) => {
                  update(active.id, (f) => ({ messages: [...f.messages, { role: "user", content: label }] }));
                  void send("", answers);
                }}
              />
            }
            extra={
              proposal && proposal.familyId === active.id ? (
                <AIConfirm
                  key={proposal.items.map((p) => p.field).join()}
                  proposals={proposal.items}
                  lang={lang}
                  onConfirm={(answers) => {
                    setProposal(null);
                    void send("", answers);
                  }}
                  onReject={() => {
                    setProposal(null);
                    void send("");
                  }}
                />
              ) : undefined
            }
          />
        )}
        {view === "results" && last?.results && <HouseholdCta lang={lang} />}
        {view === "results" && (
          <ResultsView
            results={last?.results ?? null}
            nearMisses={last?.near_misses}
            deadlines={last?.deadlines}
            lang={lang}
            holder={active.label}
            ai={{ enabled: aiOn, profile: last?.profile ?? {}, held: heldDocs }}
          />
        )}
        {view === "plan" && (
          <PlanView
            key={active.sessionId}
            plan={plan}
            lang={lang}
            onMakePlan={makePlan}
            canPlan={eligibleIds.length > 0}
            busy={busy}
            deadlines={last?.deadlines}
            storageKey={checkedKey(active.sessionId)}
            applications={active.applications}
            onApplication={(sid, a) =>
              update(active.id, (f) => {
                const next = { ...(f.applications ?? {}) };
                if (a) next[sid] = a;
                else delete next[sid];
                return { applications: next };
              })
            }
            reminders={due}
          />
        )}
        {view === "documents" && (
          <DocumentsView
            lang={lang}
            schemeIds={eligibleIds}
            wallet={active.documents}
            aiOn={aiOn}
            onWallet={(next) => update(active.id, () => ({ documents: next }))}
          />
        )}
        {HELP.includes(view) && <HelpNav view={view as HelpView} lang={lang} onView={setView} />}
        {view === "fix" && <FixView lang={lang} />}
        {view === "scam" && (
          <ScamView
            lang={lang}
            bundle={off.bundle}
            onLetter={(details) => {
              setLetterPrefill({ kind: "fraud", details });
              setView("letter");
            }}
          />
        )}
        {view === "letter" && (
          <LetterView
            key={`${active.id}:${JSON.stringify(letterPrefill)}`}
            lang={lang}
            prefill={letterPrefill}
            applications={active.applications}
            channels={off.bundle?.channels ?? []}
            senderKey={`sc-letter-sender:${active.id}`}
          />
        )}
        {view === "household" && (
          <HouseholdView
            key={active.id}
            family={active}
            lang={lang}
            onHousehold={(h) => update(active.id, () => ({ household: h }))}
            onResult={(r) => update(active.id, () => ({ householdResult: r }))}
          />
        )}
        {view === "families" && (
          <FamiliesView
            families={fam.families}
            activeId={fam.activeId}
            lang={lang}
            onOpen={(id) => {
              fam.setActiveId(id);
              setView("chat");
            }}
            onAdd={(label) => {
              fam.add(label);
              setView("chat");
            }}
            onRename={(id, label) => update(id, () => ({ label }))}
            onRemove={fam.remove}
            onSavePlan={(id, p) => update(id, () => ({ plan: p }))}
            onSelect={fam.setActiveId}
          />
        )}
      </main>
    </div>
  );
}
