import { useState } from "react";
import { api } from "../api";
import { readChecked, type Family } from "../families";
import { reminders, usableDocuments } from "../tracker";
import { localizeFamily } from "../dataText";
import { t } from "../i18n";
import type { Lang, Plan } from "../types";
import { deadlineText } from "./Deadlines";
import { ImpactReport } from "./ImpactReport";
import { PrintPortal } from "./Printable";
import { IconBell, IconCheck, IconEdit, IconHourglass, IconPlus, IconPrinter, IconTrash, IconUsers } from "./icons";

function summary(f: Family) {
  const r = f.last?.results;
  const deadlines = f.last?.deadlines ?? [];
  const checked = readChecked(f.sessionId);
  const steps = f.plan?.steps ?? [];
  return {
    started: !!r && Object.keys(f.last?.profile ?? {}).length > 0,
    eligible: r?.eligible.length ?? 0,
    needsInfo: r?.needs_info.length ?? 0,
    next: deadlines[0],
    done: steps.filter((s) => checked[s.target_id]).length,
    total: steps.length,
    reminders: reminders(f.applications, f.documents).length,
  };
}

/** One printable page per family: what they qualify for, deadlines, and the steps in order. */
export function PrintSheet({ family, lang }: { family: Family; lang: Lang }) {
  const r = family.last?.results;
  const checked = readChecked(family.sessionId);
  const questions = family.last?.questions ?? [];
  return (
    <article className="print-sheet" aria-label={t("checklistFor", lang, { name: family.label })}>
      <header>
        <h1>{t("checklistFor", lang, { name: family.label })}</h1>
        <p>
          {t("appName", lang)} · {t("printedOn", lang, { date: new Date().toLocaleDateString(lang === "en" ? "en-IN" : `${lang}-IN`) })}
        </p>
      </header>
      {r && r.eligible.length > 0 && (
        <section>
          <h2>{t("eligible", lang)}</h2>
          <ul>
            {r.eligible.map((d) => (
              <li key={d.scheme_id}>
                <strong>{d.scheme_name}</strong>
                {!d.verified && <em> ({t("notVerified", lang)})</em>}
                <br />
                <small>{d.benefit}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(family.last?.deadlines ?? []).length > 0 && (
        <section>
          <h2>{t("deadlinesTitle", lang)}</h2>
          <ul>
            {family.last!.deadlines!.map((d) => (
              <li key={`${d.scheme_id}-${d.rule_id}`}>
                <strong>{d.scheme_name}</strong>: {deadlineText(d, lang)}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2>{t("stepsToDo", lang)}</h2>
        {family.plan && family.plan.steps.length > 0 ? (
          <ol className="print-steps">
            {family.plan.steps.map((s) => (
              <li key={s.target_id}>
                <span className="box" aria-hidden="true">
                  {checked[s.target_id] ? "☑" : "☐"}
                </span>
                <span>
                  <strong>{s.name}</strong>
                  {s.issued_by && (
                    <>
                      <br />
                      <small>
                        {t("from", lang)}: {s.issued_by}
                      </small>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p>{t("noPlanYet", lang)}</p>
        )}
      </section>
      {questions.length > 0 && (
        <section>
          <h2>{t("stillToAsk", lang)}</h2>
          <ul>
            {questions.map((q) => (
              <li key={q.field}>{q.question}</li>
            ))}
          </ul>
        </section>
      )}
      <footer>{t("notice", lang)}</footer>
    </article>
  );
}

function FamilyCard({
  f,
  active,
  lang,
  onOpen,
  onRename,
  onRemove,
  onPrint,
  onOpenHousehold,
}: {
  f: Family;
  active: boolean;
  lang: Lang;
  onOpen: () => void;
  onRename: (label: string) => void;
  onRemove: () => void;
  onPrint: () => void;
  onOpenHousehold: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(f.label);
  const s = summary(f);
  return (
    <li className={`family card ${active ? "active" : ""}`}>
      <div className="family-head">
        <span className="family-avatar" aria-hidden="true">
          {f.label.trim().charAt(0).toUpperCase() || "?"}
        </span>
        {editing ? (
          <form
            className="family-rename"
            onSubmit={(e) => {
              e.preventDefault();
              if (label.trim()) onRename(label.trim());
              setEditing(false);
            }}
          >
            <input aria-label={t("rename", lang)} value={label} onChange={(e) => setLabel(e.target.value)} autoFocus maxLength={60} />
            <button type="submit" className="icon-btn" aria-label={t("save", lang)}>
              <IconCheck size={16} strokeWidth={3} />
            </button>
          </form>
        ) : (
          <h3>
            {f.label}
            {active && <span className="pill pill-muted">{t("current", lang)}</span>}
          </h3>
        )}
        {!editing && (
          <button className="icon-btn" onClick={() => (setLabel(f.label), setEditing(true))} aria-label={`${t("rename", lang)}: ${f.label}`} title={t("rename", lang)}>
            <IconEdit size={16} />
          </button>
        )}
      </div>
      {s.started ? (
        <div className="family-stats">
          <span className="rs-item rs-eligible">
            <strong>{s.eligible}</strong> {t("eligible", lang)}
          </span>
          {s.needsInfo > 0 && (
            <span className="rs-item rs-needs_info">
              <strong>{s.needsInfo}</strong> {t("needs_info", lang)}
            </span>
          )}
          {s.total > 0 && <span className="family-progress">{t("progress", lang, { n: s.done, m: s.total })}</span>}
          {s.reminders > 0 && (
            <span className="family-reminders">
              <IconBell size={13} /> {s.reminders} {t("remindersTitle", lang)}
            </span>
          )}
        </div>
      ) : (
        <p className="muted">{t("notStarted", lang)}</p>
      )}
      {s.next && (
        <p className={`family-deadline urg-${s.next.urgency}`}>
          <IconHourglass size={15} /> <strong>{t("nextDeadline", lang)}:</strong> {s.next.scheme_name}, {deadlineText(s.next, lang)}
        </p>
      )}
      <div className="family-actions">
        <button className="icon-btn" onClick={onRemove} aria-label={`${t("remove", lang)}: ${f.label}`} title={t("remove", lang)}>
          <IconTrash size={16} />
        </button>
        <a className="family-hh" href="#household" onClick={onOpenHousehold}>
          <IconUsers size={16} /> {t("householdTitle", lang)}
        </a>
        <button className="ghost" onClick={onPrint} disabled={!s.started}>
          <IconPrinter size={16} /> {t("printChecklist", lang)}
        </button>
        <button className="primary" onClick={onOpen}>
          {t("open", lang)}
        </button>
      </div>
    </li>
  );
}

export function FamiliesView({
  families,
  activeId,
  lang,
  onOpen,
  onAdd,
  onRename,
  onRemove,
  onSavePlan,
  onSelect,
}: {
  families: Family[];
  activeId: string;
  lang: Lang;
  onOpen: (id: string) => void;
  onAdd: (label: string) => void;
  onRename: (id: string, label: string) => void;
  onRemove: (id: string) => void;
  onSavePlan: (id: string, plan: Plan) => void;
  onSelect: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [printing, setPrinting] = useState<{ family: Family; at: number } | null>(null);

  const print = async (f: Family) => {
    // A family with eligible schemes but no plan yet gets one, so the checklist has steps.
    const eligible = f.last?.results?.eligible.map((d) => d.scheme_id) ?? [];
    let family = f;
    if (!f.plan && eligible.length) {
      try {
        const held = [...new Set([...(f.last?.held_documents ?? []), ...usableDocuments(f.documents)])];
        const r = await api.plan(eligible, held);
        onSavePlan(f.id, r.plan);
        family = { ...f, plan: r.plan };
      } catch {
        /* print without steps */
      }
    }
    setPrinting({ family, at: Date.now() }); // a new key each time, so printing again works
  };

  return (
    <div className="families">
      <div className="hero-card">
        <div className="hero-icon">
          <IconUsers size={26} />
        </div>
        <div className="hero-text">
          <h2>{t("familiesTitle", lang)}</h2>
          <p>{t("familiesHint", lang)}</p>
        </div>
      </div>

      <form
        className="card add-family"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onAdd(name.trim());
          setName("");
        }}
      >
        <label htmlFor="family-name" className="visually-hidden">
          {t("familyName", lang)}
        </label>
        <input id="family-name" value={name} placeholder={t("familyName", lang)} onChange={(e) => setName(e.target.value)} maxLength={60} />
        <button type="submit" className="primary" disabled={!name.trim()}>
          <IconPlus size={18} /> {t("addFamily", lang)}
        </button>
      </form>

      <ImpactReport families={families.filter((f) => !f.example)} lang={lang} />

      <ul className="family-list">
        {families.map((f) => (
          <FamilyCard
            key={f.id}
            f={f}
            active={f.id === activeId}
            lang={lang}
            onOpen={() => onOpen(f.id)}
            onRename={(label) => onRename(f.id, label)}
            onRemove={() => {
              if (window.confirm(t("confirmRemove", lang, { name: f.label }))) onRemove(f.id);
            }}
            onPrint={() => void print(f)}
            onOpenHousehold={() => onSelect(f.id)}
          />
        ))}
      </ul>
      {printing && (
        <PrintPortal key={printing.at} auto onDone={() => setPrinting(null)}>
          <PrintSheet family={localizeFamily(printing.family, lang)} lang={lang} />
        </PrintPortal>
      )}
    </div>
  );
}
