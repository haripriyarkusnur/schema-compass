import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isBlank, signedInBefore, useAccount } from "./account";
import { api } from "./api";
import { AuthView } from "./components/AuthView";
import { Landing } from "./components/Landing";
import { LangSwitch, SiteBar, ThemeButton } from "./components/SiteBar";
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
import { ExploreView } from "./components/ExploreView";
import {
  IconChat,
  IconCompass,
  IconFile,
  IconList,
  IconRefresh,
  IconRoute,
  IconSparkle,
  IconTool,
  IconUsers,
  IconWifiOff,
} from "./components/icons";
import { Notice } from "./components/Notice";
import { PlanView } from "./components/PlanView";
import { ResultsView } from "./components/ResultsView";
import { checkedKey, loadFamilies, newId, useFamilies } from "./families";
import { reminders as remindersFor, usableDocuments } from "./tracker";
import { t } from "./i18n";
import { offlineChat } from "./offline/chat";
import { isNetworkError, useOffline } from "./offline/store";
import type { Lang, Proposal } from "./types";
import { MyPage } from "./components/MyPage";
import type { Example } from "./examples";
import { clearDevice } from "./share";
import { errorText, localize, localizeFamily } from "./dataText";
import { OfflineKB } from "./offline/engine";

type Tab = "chat" | "results" | "explore" | "plan" | "documents" | "fix";
type View = Tab | "families" | "household" | "scam" | "letter" | "me" | "home" | "signin" | "signup";
const HELP: View[] = ["fix", "scam", "letter"];
const TABS: { id: Tab; key: "tabChat" | "tabResults" | "tabExplore" | "tabPlan" | "tabDocuments" | "tabFix"; Icon: typeof IconChat }[] = [
  { id: "chat", key: "tabChat", Icon: IconChat },
  { id: "results", key: "tabResults", Icon: IconList },
  { id: "explore", key: "tabExplore", Icon: IconSparkle },
  { id: "plan", key: "tabPlan", Icon: IconRoute },
  { id: "documents", key: "tabDocuments", Icon: IconFile },
  { id: "fix", key: "tabFix", Icon: IconTool },
];
const VIEWS: View[] = [...TABS.map((x) => x.id), "families", "household", "scam", "letter", "me", "home", "signin", "signup"];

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

/** Nothing entered on this device yet: the address without a "#" shows the landing page. */
const firstVisit = () => loadFamilies("").every(isBlank);

/** The hash is "#view" or "#view?key=value" (e.g. "#letter?app=pm_kisan"). */
function readHash(): { view: View; params: URLSearchParams } {
  const [v, q = ""] = window.location.hash.replace("#", "").split("?");
  const view = VIEWS.includes(v as View) ? (v as View) : !v && firstVisit() ? "home" : "chat";
  return { view, params: new URLSearchParams(q) };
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
  const [theme, setTheme] = useStored<"light" | "dark">("sc-look", () => "dark");
  const fam = useFamilies(t("me", lang));
  const [view, setView, hashParams] = useHashView();
  const off = useOffline();
  const account = useAccount(fam.families, fam.setFamilies, off.kb, lang, t("me", lang));
  const [letterPrefill, setLetterPrefill] = useState<LetterPrefill | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiOn, setAiOn] = useState(false);
  const [sourcesOn, setSourcesOn] = useState(false);
  const [proposal, setProposal] = useState<{ familyId: string; items: Proposal[] } | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t("appName", lang);
  }, [lang]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // AI features that need a model are shown only when the backend has one configured.
  useEffect(() => {
    api
      .health()
      .then((h) => {
        setAiOn(!!h.llm_configured);
        setSourcesOn(!!h.sources_indexed);
      })
      .catch(() => setAiOn(false));
  }, []);

  const { active, update } = fam;
  const last = active.last;
  const plan = active.plan;
  // What is stored keeps the language it was written in; what is shown follows the switch.
  const shown = useMemo(() => localizeFamily(active, lang), [active, lang]);
  const shownFamilies = useMemo(() => fam.families.map((f) => localizeFamily(f, lang)), [fam.families, lang]);
  const shownKb = useMemo(() => (off.bundle ? new OfflineKB(localize(off.bundle, lang)) : null), [off.bundle, lang]);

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
        const res = await api.chat(sessionId, message, lang, answers, active.last?.profile);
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
    if (!off.online || !account.allowed) return;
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
  }, [off.online, account.allowed, fam.families, lang, update, off.setOnline]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const due = remindersFor(shown.applications, shown.documents);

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
    const a = shown.applications?.[appParam];
    if (a)
      setLetterPrefill({
        kind: a.status === "rejected" ? "application_rejected" : a.status === "approved" ? "payment_not_received" : "application_pending",
        scheme: a.scheme_name,
        reference: a.reference,
        appliedOn: a.appliedOn,
      });
  }, [view, appParam, shown.applications]);

  const startOver = () => {
    localStorage.removeItem(checkedKey(active.sessionId));
    update(active.id, () => ({ sessionId: newId(), messages: [], last: null, plan: null }));
    setView("chat");
  };

  // New family / new session: greet in the chosen language (once, even under StrictMode).
  const greeted = useRef<string | null>(null);
  useEffect(() => {
    if (account.allowed && account.checked && active.messages.length === 0 && greeted.current !== active.sessionId) {
      greeted.current = active.sessionId;
      void send("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active.sessionId, account.allowed, account.checked]);

  const badge = (id: Tab) =>
    id === "results" && last?.results
      ? last.results.eligible.length
      : id === "plan" && due.length
        ? due.length
        : id === "plan" && plan
          ? plan.steps.length
          : 0;

  // An example gets its own family, so it never mixes with anyone's real answers.
  const runExample = async (ex: Example) => {
    const existing = fam.families.find((f) => f.example === ex.id);
    if (existing?.last) {
      fam.setActiveId(existing.id);
      return setView("results");
    }
    const label = t(ex.label, lang);
    const f = existing ?? fam.add(label);
    fam.setActiveId(f.id);
    greeted.current = f.sessionId;
    update(f.id, () => ({ example: ex.id, messages: [{ role: "user", content: label }] }));
    setView("results");
    setBusy(true);
    setError(null);
    try {
      const res = await api.chat(f.sessionId, "", lang, ex.answers);
      update(f.id, (c) => ({ last: res, messages: [...c.messages, { role: "assistant", content: res.reply }] }));
      const ids = res.results?.eligible.map((d) => d.scheme_id) ?? [];
      if (ids.length) {
        const { plan: made } = await api.plan(ids, []);
        update(f.id, () => ({ plan: made }));
      }
    } catch (e) {
      if (isNetworkError(e) && off.kb) {
        off.setOnline(false);
        const r = offlineChat(off.kb, null, f.sessionId, "", ex.answers, lang, t("notice", lang));
        update(f.id, (c) => ({
          last: r.response,
          pendingSync: r.accepted,
          messages: [...c.messages, { role: "assistant", content: r.response.reply }],
        }));
      } else setError(isNetworkError(e) ? t("offlineNoBundle", lang) : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /** Delete the conversations on the server too, then everything in this browser. */
  const deleteAll = async () => {
    if (account.user) {
      try {
        await api.deleteAccount();
      } catch {
        return setError(t("acDeleteFailed", lang)); // nothing is deleted halfway
      }
    }
    await Promise.allSettled(fam.families.map((f) => api.forget(f.sessionId)));
    clearDevice();
    window.location.hash = "";
    window.location.reload();
  };

  /** Phones are shared: signing out also takes the answers off this device. */
  const signOut = async () => {
    let saved = await account.save();
    for (let i = 0; !saved && i < 8; i++) {
      await new Promise((r) => window.setTimeout(r, 300));
      saved = await account.save();
    }
    if (!saved && !window.confirm(t("acUnsaved", lang))) return;
    try {
      await api.signOut();
    } catch {
      return setError(t("acNoServer", lang)); // the session would still be open
    }
    clearDevice();
    localStorage.setItem("sc-lang", JSON.stringify(lang));
    localStorage.setItem("sc-look", JSON.stringify(theme));
    window.location.hash = "home";
    window.location.reload();
  };

  // Everything except the front page needs an account. The page someone asked for (or the
  // example they tapped) is remembered and opened once they are signed in.
  const open = account.checked && account.allowed;
  const authPage = view === "signin" || view === "signup";
  // A ref, so it is taken exactly once however often this renders on the way in.
  const wanted = useRef<{ hash?: string; example?: Example }>({});
  useEffect(() => {
    if (!open && view !== "home" && !authPage) wanted.current = { hash: window.location.hash };
  }, [open, view, authPage, hashParams]);
  useEffect(() => {
    if (!open || (!authPage && !wanted.current.example)) return;
    const { hash, example: ex } = wanted.current;
    wanted.current = {};
    if (ex) void runExample(ex);
    else if (hash) window.location.hash = hash;
    else setView(fam.families.every(isBlank) ? "chat" : "me");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, authPage]);
  const example = (ex: Example) => {
    if (open) return void runExample(ex);
    wanted.current = { example: ex };
    setView(signedInBefore() ? "signin" : "signup");
  };

  if (view === "home" || authPage || !open) {
    // Asked for a page of the app: people who had an account here sign in, others sign up.
    const mode = view === "signin" || view === "signup" ? view : signedInBefore() ? "signin" : "signup";
    return (
      <div className="app site">
        <SiteBar lang={lang} onLang={setLang} theme={theme} onTheme={setTheme}>
          {open ? (
            <a className="bar-link" href="#me">{t("myPage", lang)}</a>
          ) : (
            view === "home" && <a className="bar-link" href="#signin">{t("acSignIn", lang)}</a>
          )}
        </SiteBar>
        {view === "home" ? (
          <Landing lang={lang} kb={shownKb} signedIn={open} onExample={example} />
        ) : !account.checked ? (
          <p className="auth-waiting" role="status">{t("acWait", lang)}</p>
        ) : (
          <AuthView
            key={mode}
            mode={mode}
            note={!authPage || !!wanted.current.hash || !!wanted.current.example}
            lang={lang}
            kb={shownKb}
            hasAnswers={fam.families.some((f) => !f.example && !isBlank(f))}
            onSignIn={account.signIn}
            onSignUp={account.signUp}
          />
        )}
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#home">
            <span className="logo" aria-hidden="true">
              <IconCompass size={26} />
            </span>
            <h1>{t("appName", lang)}</h1>
          </a>
          <div className="controls">
            <button
              className={`family-pill ${view === "me" || view === "families" ? "on" : ""}`}
              onClick={() => setView("me")}
              title={t("myPage", lang)}
              aria-label={`${t("myPage", lang)}: ${shown.label}`}
            >
              <IconUsers size={16} />
              <span className="family-name">{shown.label}</span>
              {fam.families.length > 1 && <span className="family-count">{fam.families.length}</span>}
            </button>
            {account.checked && !account.user && (
              <a className="bar-link in-app" href="#signin">{t("acSignIn", lang)}</a>
            )}
            <LangSwitch lang={lang} onLang={setLang} />
            <ThemeButton lang={lang} theme={theme} onTheme={setTheme} />
            <button className="icon-btn on-dark" onClick={startOver} title={t("startOver", lang)} aria-label={t("startOver", lang)}>
              <IconRefresh size={18} />
            </button>
          </div>
        </div>
        <nav className="tabs" aria-label={t("sections", lang)}>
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
            {errorText(error, lang)}
          </p>
        )}
        {view === "chat" && (
          <ChatView
            messages={shown.messages}
            questions={shown.last?.questions ?? []}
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
                onExample={(ex) => void runExample(ex)}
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
                  proposals={localize(proposal.items, lang)}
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
        {view === "results" && (
          <ResultsView
            results={shown.last?.results ?? null}
            nearMisses={shown.last?.near_misses}
            deadlines={shown.last?.deadlines}
            lang={lang}
            holder={shown.label}
            aside={<HouseholdCta lang={lang} />}
            ai={{ enabled: aiOn, sources: sourcesOn, profile: last?.profile ?? {}, held: heldDocs }}
          />
        )}
        {view === "explore" && <ExploreView key={hashParams.get("m") ?? ""} kb={shownKb} profile={last?.profile ?? {}} held={heldDocs} lang={lang} initialMode={hashParams.get("m")} />}
        {view === "plan" && (
          <PlanView
            key={active.sessionId}
            plan={shown.plan}
            lang={lang}
            onMakePlan={makePlan}
            canPlan={eligibleIds.length > 0}
            busy={busy}
            deadlines={shown.last?.deadlines}
            storageKey={checkedKey(active.sessionId)}
            applications={shown.applications}
            onApplication={(sid, a) =>
              update(active.id, (f) => {
                const next = { ...(f.applications ?? {}) };
                if (a) next[sid] = a;
                else delete next[sid];
                return { applications: next };
              })
            }
            reminders={due}
            kb={shownKb}
            held={heldDocs}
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
            applications={shown.applications}
            channels={off.bundle?.channels ?? []}
            senderKey={`sc-letter-sender:${active.id}`}
          />
        )}
        {view === "household" && (
          <HouseholdView
            key={active.id}
            family={shown}
            lang={lang}
            onHousehold={(h) => update(active.id, () => ({ household: h }))}
            onResult={(r) => update(active.id, () => ({ householdResult: r }))}
          />
        )}
        {view === "families" && (
          <FamiliesView
            families={shownFamilies}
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
            onRemove={(id) => {
              const f = fam.families.find((x) => x.id === id);
              if (f) void api.forget(f.sessionId).catch(() => {});
              fam.remove(id);
            }}
            onSavePlan={(id, p) => update(id, () => ({ plan: p }))}
            onSelect={fam.setActiveId}
          />
        )}
        {view === "me" && (
          <MyPage
            family={shown}
            families={fam.families}
            reminders={due}
            kb={off.kb}
            lang={lang}
            onRestore={fam.addMany}
            onDeleteAll={() => void deleteAll()}
            account={account}
            onSignOut={() => void signOut()}
          />
        )}
      </main>
    </div>
  );
}
