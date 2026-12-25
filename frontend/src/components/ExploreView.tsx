import { useMemo, useState } from "react";
import {
  MAX_AGE,
  diff,
  documentLeverage,
  graphLayout,
  levers,
  lifeEvents,
  lifeMap,
  runs,
  type GEdge,
  type Lever,
  type Profile,
} from "../explore";
import { t } from "../i18n";
import { shortName } from "../names";
import { evaluateAll, neededDocuments, type OfflineKB } from "../offline/engine";
import type { Decision, Lang, Status } from "../types";
import { CompareSchemes } from "./CompareSchemes";
import { IconCheck, IconFile, IconHourglass, IconList, IconRoute, IconSparkle, IconX } from "./icons";

export { shortName };

type Mode = "life" | "whatif" | "graph" | "compare";
const MODES: Mode[] = ["life", "whatif", "graph", "compare"];

export function ExploreView({
  kb,
  profile,
  held,
  lang,
  initialMode,
}: {
  kb: OfflineKB | null;
  profile: Profile;
  held: string[];
  lang: Lang;
  /** from the link "#explore?m=whatif" */
  initialMode?: string | null;
}) {
  const [mode, setMode] = useState<Mode>(MODES.find((m) => m === initialMode) ?? "life");
  if (!kb) return <p className="alert">{t("exploreNoData", lang)}</p>;
  const modes: { id: Mode; label: string; Icon: typeof IconRoute }[] = [
    { id: "life", label: t("exLife", lang), Icon: IconHourglass },
    { id: "whatif", label: t("exWhatIf", lang), Icon: IconSparkle },
    { id: "graph", label: t("exGraph", lang), Icon: IconRoute },
    { id: "compare", label: t("exCompare", lang), Icon: IconList },
  ];
  return (
    <div className="explore">
      <header className="explore-head">
        <h2>{t("exploreTitle", lang)}</h2>
        <p>{t("exploreHint", lang)}</p>
        <div className="seg" role="tablist" aria-label={t("tabExplore", lang)}>
          {modes.map(({ id, label, Icon }) => (
            <button key={id} role="tab" aria-selected={mode === id} className={mode === id ? "on" : ""} onClick={() => setMode(id)}>
              <Icon size={16} />
              {label}
            </button>
          ))}
        </div>
      </header>
      {mode === "life" && <LifeMap kb={kb} profile={profile} held={held} lang={lang} />}
      {mode === "whatif" && <WhatIf kb={kb} profile={profile} held={held} lang={lang} />}
      {mode === "graph" && <DocGraph kb={kb} profile={profile} held={held} lang={lang} />}
      {mode === "compare" && <CompareSchemes kb={kb} profile={profile} held={held} lang={lang} />}
    </div>
  );
}

// ------------------------------------------------------------------ life map

function LifeMap({ kb, profile, held, lang }: { kb: OfflineKB; profile: Profile; held: string[]; lang: Lang }) {
  const rows = useMemo(() => lifeMap(kb, profile, held), [kb, profile, held]);
  const age = typeof profile.age === "number" ? Math.min(MAX_AGE, Math.max(0, Math.round(profile.age))) : null;
  const events = age === null ? [] : lifeEvents(rows, age).slice(0, 4);
  const pct = (a: number) => `${(a / (MAX_AGE + 1)) * 100}%`;
  const visible = rows.filter((r) => r.opensAt !== null);
  const never = rows.length - visible.length;
  return (
    <section className="card explore-card" aria-label={t("exLife", lang)}>
      <p className="muted small">{t("lifeHint", lang)}</p>
      {age === null && <p className="alert alert-soft">{t("lifeNoAge", lang)}</p>}
      {events.length > 0 && (
        <div className="life-events">
          <h3>{t("lifeAhead", lang)}</h3>
          <ul>
            {events.map((e) => (
              <li key={e.scheme_id} className={`ev ev-${e.kind}`}>
                <span className="ev-years">{e.inYears}</span>
                <span>{t(e.kind === "closes" ? "lifeCloses" : "lifeOpens", lang, { name: shortName(e.scheme_name), n: e.inYears, age: e.age })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="life">
        <div className="life-row life-axis" aria-hidden="true">
          <span className="life-label">{t("lifeAge", lang)}</span>
          <div className="life-track axis">
            {[0, 10, 20, 30, 40, 50, 60, 70, 80, 90].map((a) => (
              <span key={a} className="lm-tick" style={{ left: pct(a) }}>
                {a}
              </span>
            ))}
            {age !== null && (
              <span className="you-flag" style={{ left: pct(age + 0.5) }}>
                {t("lifeYou", lang, { age })}
              </span>
            )}
          </div>
        </div>
        {visible.map((r) => (
          <div key={r.scheme_id} className={`life-row ${r.now && r.now !== "ineligible" ? "is-now" : ""}`}>
            <span className="life-label" title={r.scheme_name}>
              {shortName(r.scheme_name)}
            </span>
            <div className="life-track" role="img" aria-label={describeRuns(r.byAge, r.scheme_name, lang)}>
              {runs(r.byAge)
                .filter((x) => x.status !== "ineligible")
                .map((x) => (
                  <span
                    key={x.from}
                    className={`band band-${x.status}`}
                    style={{ left: pct(x.from), width: pct(x.to - x.from + 1) }}
                    title={`${shortName(r.scheme_name)}: ${x.from}–${x.to}`}
                  />
                ))}
              {age !== null && <span className="you-line" style={{ left: pct(age + 0.5) }} />}
            </div>
          </div>
        ))}
      </div>
      <div className="legend">
        <span><i className="sw sw-eligible" /> {t("lifeCan", lang)}</span>
        <span><i className="sw sw-needs_info" /> {t("lifeMaybe", lang)}</span>
        {never > 0 && <span className="muted">+{never} {t("graphNotForYou", lang).toLowerCase()}</span>}
      </div>
    </section>
  );
}

function describeRuns(byAge: Status[], name: string, lang: Lang): string {
  const parts = runs(byAge)
    .filter((x) => x.status !== "ineligible")
    .map((x) => `${x.from}–${x.to} ${t(x.status === "eligible" ? "lifeCan" : "lifeMaybe", lang)}`);
  return `${name}: ${parts.join(", ")}`;
}

// ------------------------------------------------------------------ what if

function WhatIf({ kb, profile, held, lang }: { kb: OfflineKB; profile: Profile; held: string[]; lang: Lang }) {
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const all = useMemo(() => levers(kb, profile, held), [kb, profile, held]);
  const base = useMemo(() => evaluateAll(kb, profile, held), [kb, profile, held]);
  const scenario = useMemo(() => evaluateAll(kb, { ...profile, ...picked }, held), [kb, profile, picked, held]);
  const changed = Object.keys(picked).length > 0;
  const d = diff(base, scenario);
  const count = (ds: Decision[]) => ds.filter((x) => x.status === "eligible").length;
  const toggle = (l: Lever) =>
    setPicked((cur) => {
      const next = { ...cur };
      if (next[l.field] === l.value) delete next[l.field];
      else next[l.field] = l.value;
      return next;
    });

  return (
    <section className="card explore-card" aria-label={t("exWhatIf", lang)}>
      <p className="muted small">{t("whatIfHint", lang)}</p>
      <div className={`scenario ${changed ? "on" : ""}`} aria-live="polite">
        <div className="sc-num">
          <span className="sc-label">{t("whatIfNow", lang)}</span>
          <strong>{count(base)}</strong>
        </div>
        <span className="sc-arrow" aria-hidden="true">→</span>
        <div className="sc-num">
          <span className="sc-label">{t("whatIfWith", lang)}</span>
          <strong>{count(scenario)}</strong>
        </div>
        <div className="sc-changes">
          {d.better.map((c) => (
            <span key={c.scheme_id} className={`pill pill-up to-${c.to}`}>
              <IconCheck size={12} strokeWidth={3} /> {shortName(c.scheme_name)}
            </span>
          ))}
          {d.worse.map((c) => (
            <span key={c.scheme_id} className="pill pill-down">
              <IconX size={12} strokeWidth={3} /> {shortName(c.scheme_name)}
            </span>
          ))}
        </div>
        {changed && (
          <button className="ghost small" onClick={() => setPicked({})}>
            {t("whatIfReset", lang)}
          </button>
        )}
      </div>
      {all.length === 0 && <p className="muted">{t("whatIfNone", lang)}</p>}
      <ul className="levers">
        {all.map((l) => {
          const f = kb.fields.get(l.field);
          const on = picked[l.field] === l.value;
          return (
            <li key={`${l.field}:${l.value}`}>
              <button className={`lever ${on ? "on" : ""}`} aria-pressed={on} onClick={() => toggle(l)}>
                <span className="lever-q">{f?.question?.[lang] ?? f?.question?.en ?? f?.description ?? l.field}</span>
                <span className="lever-a">
                  {t("whatIfAnswer", lang)}: <b>{t(l.value ? "yes" : "no", lang)}</b>
                  {l.fixable && <span className="tag-fix">{t("whatIfCanChange", lang)}</span>}
                </span>
                <span className="lever-fx">
                  {l.better.length > 0 && (
                    <span className="fx fx-up">
                      +{l.better.length} {t("whatIfOpens", lang).toLowerCase()}: {l.better.map((c) => shortName(c.scheme_name)).join(", ")}
                    </span>
                  )}
                  {l.worse.length > 0 && (
                    <span className="fx fx-down">
                      −{l.worse.length} {t("whatIfCloses", lang).toLowerCase()}: {l.worse.map((c) => shortName(c.scheme_name)).join(", ")}
                    </span>
                  )}
                </span>
                <span className={`switch ${on ? "on" : ""}`} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ document graph

const W = 760;
const ROW = 34;

function DocGraph({ kb, profile, held, lang }: { kb: OfflineKB; profile: Profile; held: string[]; lang: Lang }) {
  const decisions = useMemo(() => evaluateAll(kb, profile, held), [kb, profile, held]);
  const status = new Map(decisions.map((d) => [d.scheme_id, d.status]));
  const order = [...decisions]
    .sort((a, b) => rank(a.status) - rank(b.status) || a.scheme_name.localeCompare(b.scheme_name))
    .map((d) => d.scheme_id);
  const { nodes, edges, height } = useMemo(() => graphLayout(kb, order, { width: W, rowH: ROW, top: 28 }), [kb, order.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const pos = new Map(nodes.map((n) => [n.id, n]));
  const heldSet = new Set(held);
  const leverage = documentLeverage(kb, decisions, held);
  const best = leverage[0];
  const [sel, setSel] = useState<string | null>(null);

  // What lights up for the selection: a scheme's whole document closure, or a document's schemes.
  const lit = useMemo(() => {
    if (!sel) return null;
    const s = kb.schemes.get(sel);
    if (s) return new Set([sel, ...neededDocuments(kb, s.required_documents), ...s.conflicts_with]);
    const users = [...kb.schemes.values()].filter((x) => neededDocuments(kb, x.required_documents).has(sel)).map((x) => x.id);
    return new Set([sel, ...kb.requires(sel), ...users]);
  }, [sel, kb]);
  const edgeLit = (e: GEdge) => !lit || (lit.has(e.from) && lit.has(e.to));

  const path = (e: GEdge) => {
    const a = pos.get(e.from)!;
    const b = pos.get(e.to)!;
    if (e.kind === "requires") {
      const mx = (a.x + b.x) / 2;
      return `M${a.x - 8},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x + 8},${b.y}`;
    }
    // doc->doc and scheme<->scheme: an arc bulging left of the column
    if (e.kind === "doc_requires") {
      const x = a.x + 30 + Math.abs(a.y - b.y) * 0.1;
      return `M${a.x + 7},${a.y} C${x},${a.y} ${x},${b.y} ${b.x + 7},${b.y}`;
    }
    const x = a.x - 40 - Math.abs(a.y - b.y) * 0.12;
    return `M${a.x - 7},${a.y} C${x},${a.y} ${x},${b.y} ${b.x - 7},${b.y}`;
  };

  return (
    <section className="card explore-card" aria-label={t("exGraph", lang)}>
      <p className="muted small">{t("graphHint", lang)}</p>
      <div className="best-doc">
        <span className="best-icon"><IconFile size={20} /></span>
        {best ? (
          <div>
            <span className="kicker">{t("graphBest", lang)}</span>
            <strong>{kb.bundle.documents.find((d) => d.id === best.doc)?.name ?? best.doc}</strong>
            <span className="muted small">
              {t("graphBestText", lang, { n: best.schemes.length })}: {best.schemes.map((s) => shortName(s.name)).join(", ")}
            </span>
          </div>
        ) : (
          <div><strong>{t("graphAllHeld", lang)}</strong></div>
        )}
      </div>
      <div className="graph-scroll">
        <svg className="kg" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={t("graphHint", lang)}>
          <text className="kg-col" x={W * 0.3} y={12} textAnchor="end">{t("tabDocuments", lang)}</text>
          <text className="kg-col" x={W * 0.62} y={12}>{t("graphSchemes", lang)}</text>
          {edges.map((e, i) => (
            <path key={i} d={path(e)} className={`kg-edge kg-${e.kind} ${edgeLit(e) ? "" : "kg-dim"} ${lit && edgeLit(e) ? "kg-lit" : ""} ${!lit && e.kind === "requires" && status.get(e.from) === "ineligible" ? "kg-faint" : ""}`}>
              {e.kind === "conflict" && <title>{t("graphConflict", lang)}</title>}
              {e.kind === "doc_requires" && <title>{t("graphNeedsDoc", lang)}</title>}
            </path>
          ))}
          {nodes.map((n) => {
            const dim = lit && !lit.has(n.id);
            const st = status.get(n.id);
            const cls =
              n.kind === "scheme"
                ? `kg-node kg-scheme st-${st}`
                : `kg-node kg-doc ${heldSet.has(n.id) ? "kg-held" : ""} ${best?.doc === n.id ? "kg-best" : ""}`;
            return (
              <g
                key={n.id}
                className={`${cls} ${dim ? "kg-dim" : ""} ${sel === n.id ? "kg-sel" : ""}`}
                transform={`translate(${n.x},${n.y})`}
                tabIndex={0}
                role="button"
                aria-pressed={sel === n.id}
                onClick={() => setSel(sel === n.id ? null : n.id)}
                onKeyDown={(ev) => (ev.key === "Enter" || ev.key === " ") && (ev.preventDefault(), setSel(sel === n.id ? null : n.id))}
              >
                <title>
                  {n.label}
                  {n.kind === "document" && heldSet.has(n.id) ? ` · ${t("graphHeld", lang)}` : ""}
                </title>
                {/* the whole row (dot + label) is the touch target, not just painted pixels */}
                <rect className="kg-hit" x={n.kind === "scheme" ? -14 : -200} y={-ROW / 2 + 2} width={214} height={ROW - 4} rx={8} />
                <circle r={n.kind === "scheme" ? 8 : 7} />
                {n.kind === "document" && heldSet.has(n.id) && <path d="M-3.5,0 L-1,2.5 L3.5,-2.5" className="kg-tick" />}
                <text x={n.kind === "scheme" ? 14 : -14} y={4} textAnchor={n.kind === "scheme" ? "start" : "end"}>
                  {clip(n.kind === "scheme" ? shortName(n.label) : docLabel(n.label), 34)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      {/* Phones: the same graph as a list (document -> the schemes it is needed for). */}
      <ul className="kg-list">
        {kb.bundle.documents.map((doc) => {
          const users = order.filter((id) => neededDocuments(kb, kb.schemes.get(id)!.required_documents).has(doc.id));
          if (!users.length) return null;
          return (
            <li key={doc.id} className={`${heldSet.has(doc.id) ? "kg-held" : ""} ${best?.doc === doc.id ? "kg-best" : ""}`}>
              <span className="kgl-doc">
                <i className="kgl-dot" aria-hidden="true" />
                {docLabel(doc.name)}
                {heldSet.has(doc.id) && <span className="pill pill-up">{t("graphHeld", lang)}</span>}
              </span>
              <span className="kgl-schemes">
                {users.map((id) => (
                  <span key={id} className={`pill st-pill-${status.get(id)}`}>{shortName(kb.schemes.get(id)!.name)}</span>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="legend">
        <span><i className="sw sw-eligible round" /> {t("eligible", lang)}</span>
        <span><i className="sw sw-needs_info round" /> {t("lifeMaybe", lang)}</span>
        <span><i className="sw sw-ineligible round" /> {t("graphNotForYou", lang)}</span>
        <span><i className="sw sw-held round" /> {t("graphHeld", lang)}</span>
        <span><i className="sw sw-conflict" /> {t("graphConflict", lang)}</span>
      </div>
    </section>
  );
}

function rank(s: Status) {
  return s === "eligible" ? 0 : s === "needs_info" ? 1 : 2;
}

/** "Certificate of vending / ID card ..." -> "Certificate of vending"; drops "(...)". */
function docLabel(name: string) {
  return name.replace(/\s*\([^)]*\)/g, "").split(" / ")[0].trim();
}

function clip(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}
