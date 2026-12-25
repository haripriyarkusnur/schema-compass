import { useEffect, useState } from "react";
import { api } from "../api";
import type { Family } from "../families";
import { errorText } from "../dataText";
import { t, type StringKey } from "../i18n";
import { today, usableDocuments } from "../tracker";
import type { FieldInfo, HMember, HouseholdInput, HouseholdResult, HQuestion, Lang, Relation } from "../types";
import { QuestionCard } from "./ChatView";
import { deadlineText } from "./Deadlines";
import { IconAlert, IconHourglass, IconPlus, IconTrash, IconUsers } from "./icons";
import { ReadAloud } from "./ReadAloud";
import { StatusIcon } from "./ResultsView";
import { VerifiedBadge } from "./VerifiedBadge";

const RELATIONS: Relation[] = ["self", "spouse", "son", "daughter", "father", "mother", "other"];
const GENDERS = ["male", "female", "transgender"];

let seq = 0;
const memberId = () => `m-${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** First household for a family: "me" from the chat answers, plus a daughter if they mentioned one. */
export function seedHousehold(f: Family, fields: FieldInfo[], lang: Lang): HouseholdInput {
  const scope = Object.fromEntries(fields.map((x) => [x.id, x]));
  const profile = f.last?.profile ?? {};
  const own: Record<string, unknown> = {};
  const shared: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(profile)) {
    if (scope[k]?.derived) continue; // filled from the member list instead
    (scope[k]?.scope === "household" ? shared : own)[k] = v;
  }
  const members: HMember[] = [
    { id: "m-self", name: f.label === t("me", lang) ? t("rel_self", lang) : f.label, relation: "self", profile: own },
  ];
  if (profile.has_daughter === true && typeof profile.daughter_age === "number") {
    members.push({
      id: memberId(),
      name: t("rel_daughter", lang),
      relation: "daughter",
      profile: { age: profile.daughter_age, gender: "female" },
    });
  }
  return { members, shared };
}

function questionText(q: HQuestion, lang: Lang) {
  return q.question[lang] ?? q.question.en ?? q.field;
}

function MemberRow({
  m,
  lang,
  onChange,
  onRemove,
}: {
  m: HMember;
  lang: Lang;
  onChange: (m: HMember) => void;
  onRemove?: () => void;
}) {
  const setProfile = (k: string, v: unknown) => {
    const profile = { ...m.profile };
    if (v === "" || v === undefined) delete profile[k];
    else profile[k] = v;
    onChange({ ...m, profile });
  };
  return (
    <li className="member-row">
      <span className="family-avatar" aria-hidden="true">
        {m.name.trim().charAt(0).toUpperCase() || "?"}
      </span>
      <label>
        <span>{t("memberName", lang)}</span>
        <input value={m.name} maxLength={80} onChange={(e) => onChange({ ...m, name: e.target.value })} />
      </label>
      <label>
        <span>{t("relationLabel", lang)}</span>
        <select
          value={m.relation}
          disabled={m.relation === "self"}
          onChange={(e) => onChange({ ...m, relation: e.target.value as Relation })}
        >
          {RELATIONS.filter((r) => r !== "self" || m.relation === "self").map((r) => (
            <option key={r} value={r}>
              {t(`rel_${r}` as StringKey, lang)}
            </option>
          ))}
        </select>
      </label>
      <label className="narrow">
        <span>{t("ageLabel", lang)}</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={120}
          value={typeof m.profile.age === "number" ? m.profile.age : ""}
          onChange={(e) => setProfile("age", e.target.value === "" ? "" : Number(e.target.value))}
        />
      </label>
      <label>
        <span>{t("genderLabel", lang)}</span>
        <select value={(m.profile.gender as string) ?? ""} onChange={(e) => setProfile("gender", e.target.value)}>
          <option value="">-</option>
          {GENDERS.map((g) => (
            <option key={g} value={g}>
              {t(`g_${g}` as StringKey, lang)}
            </option>
          ))}
        </select>
      </label>
      {onRemove ? (
        <button type="button" className="icon-btn" onClick={onRemove} aria-label={`${t("removeMember", lang)}: ${m.name}`}>
          <IconTrash size={16} />
        </button>
      ) : (
        <span className="icon-btn-spacer" />
      )}
    </li>
  );
}

export function HouseholdResultView({
  result,
  household,
  lang,
  onAnswer,
  busy,
}: {
  result: HouseholdResult;
  household: HouseholdInput;
  lang: Lang;
  onAnswer: (q: HQuestion, value: unknown) => void;
  busy: boolean;
}) {
  const names = Object.fromEntries(result.members.map((m) => [m.member_id, m.name]));
  const people = result.members.length;
  const summary = t("familyTotal", lang, { n: result.total_eligible, m: people });
  const spoken = [
    summary,
    ...result.household_schemes
      .filter((h) => h.status === "eligible")
      .map((h) => `${h.scheme_name}: ${names[h.applicant ?? ""] ?? ""} ${t("applies", lang)}`),
    ...result.members.flatMap((m) => m.eligible.map((d) => `${m.name}: ${d.scheme_name}`)),
  ].join("\n");
  // group questions by who they are about
  const groups = new Map<string | null, HQuestion[]>();
  for (const q of result.questions) groups.set(q.member_id, [...(groups.get(q.member_id) ?? []), q]);

  return (
    <div className="household-result" aria-live="polite">
      <div className="family-total">
        <strong>{result.total_eligible}</strong>
        <span>{summary}</span>
        <ReadAloud text={spoken} lang={lang} />
      </div>

      {result.questions.length > 0 && (
        <section className="questions household-questions" aria-labelledby="hh-q">
          <p className="questions-title" id="hh-q">
            <IconAlert size={16} /> {t("answersNeeded", lang)}
          </p>
          {[...groups.entries()].map(([mid, qs]) => (
            <div key={mid ?? "family"} className="q-group">
              <p className="q-about">{mid ? t("aboutMember", lang, { name: names[mid] ?? mid }) : t("aboutFamily", lang)}</p>
              {qs.map((q) => (
                <QuestionCard
                  key={`${mid}-${q.field}`}
                  q={{ field: q.field, question: questionText(q, lang), type: q.type ?? "str", choices: q.choices }}
                  lang={lang}
                  disabled={busy}
                  onAnswer={(_, v) => onAnswer(q, v)}
                />
              ))}
            </div>
          ))}
        </section>
      )}

      {result.household_schemes.length > 0 && (
        <section className="hh-section" aria-labelledby="hh-family">
          <h2 id="hh-family">
            <IconUsers size={18} /> {t("familySchemes", lang)}
          </h2>
          <ul className="cards">
            {result.household_schemes.map((h) => (
              <li key={h.scheme_id} className={`card hh-scheme status-${h.status}`}>
                <StatusIcon status={h.status} />
                <div className="hh-scheme-body">
                  <strong>{h.scheme_name}</strong>
                  <small>{h.benefit}</small>
                  <span className="hh-meta">
                    <span className="pill pill-muted">{t("onePerFamily", lang)}</span>
                    <span className={`pill st-pill-${h.status}`}>{t(h.status, lang)}</span>
                    {h.eligible_members.length > 0 && (
                      <span>
                        {t("whoCanApply", lang)}: {h.eligible_members.map((id) => names[id]).join(", ")}
                      </span>
                    )}
                  </span>
                </div>
                <VerifiedBadge verified={h.verified} lang={lang} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="hh-section" aria-labelledby="hh-people">
        <h2 id="hh-people">
          <IconUsers size={18} /> {t("members", lang)}
        </h2>
        <ul className="member-results">
          {result.members.map((m) => {
            const familyFor = result.household_schemes.filter((h) => h.applicant === m.member_id);
            const rel = household.members.find((x) => x.id === m.member_id)?.relation ?? m.relation;
            return (
              <li key={m.member_id} className="card member-result">
                <div className="member-head">
                  <span className="family-avatar" aria-hidden="true">
                    {m.name.charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <h3>{m.name}</h3>
                    <small>
                      {t(`rel_${rel}` as StringKey, lang)}
                      {typeof m.profile.age === "number" && ` · ${m.profile.age}`}
                    </small>
                  </div>
                </div>
                <div className="member-chips">
                  {m.eligible.map((d) => (
                    <span key={d.scheme_id} className="rs-item rs-eligible">
                      ✓ {d.scheme_name}
                    </span>
                  ))}
                  {familyFor
                    .filter((h) => h.status === "eligible")
                    .map((h) => (
                      <span key={h.scheme_id} className="rs-item rs-eligible">
                        ✓ {h.scheme_name} ({t("applies", lang)})
                      </span>
                    ))}
                  {m.needs_info.map((d) => (
                    <span key={d.scheme_id} className="rs-item rs-needs_info">
                      ? {d.scheme_name}
                    </span>
                  ))}
                  {!m.eligible.length && !m.needs_info.length && !familyFor.some((h) => h.status === "eligible") && (
                    <span className="muted">{t("nothingYet", lang)}</span>
                  )}
                </div>
                {m.deadlines.length > 0 && (
                  <ul className="member-deadlines">
                    {m.deadlines.map((d) => (
                      <li key={`${d.scheme_id}-${d.rule_id}`} className={`urg-${d.urgency}`}>
                        <IconHourglass size={14} /> <strong>{d.scheme_name}</strong>: {deadlineText(d, lang)}
                      </li>
                    ))}
                  </ul>
                )}
                {m.plan && m.plan.steps.length > 0 && (
                  <details className="member-plan">
                    <summary>{t("stepsFor", lang, { name: m.name })}</summary>
                    <ol>
                      {m.plan.steps.map((s) => (
                        <li key={s.target_id}>
                          {s.name}
                          {s.issued_by && <small> · {s.issued_by}</small>}
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export function HouseholdView({
  family,
  lang,
  onHousehold,
  onResult,
}: {
  family: Family;
  lang: Lang;
  onHousehold: (h: HouseholdInput) => void;
  onResult: (r: HouseholdResult | null) => void;
}) {
  const [fields, setFields] = useState<FieldInfo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .fields()
      .then((r) => setFields(r.fields))
      .catch(() => setFields([]));
  }, []);

  // first visit: start from what the person already told us in chat
  useEffect(() => {
    if (!family.household && fields) onHousehold(seedHousehold(family, fields, lang));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields, family.id]);

  const hh = family.household;
  if (!hh) return <p className="muted">{t("loading", lang)}</p>;

  const check = async (h: HouseholdInput = hh) => {
    setBusy(true);
    setError(null);
    try {
      const self = h.members.find((m) => m.relation === "self");
      const held = usableDocuments(family.documents, today());
      const res = await api.household({
        members: h.members.map((m) => ({ ...m, name: m.name.trim() || "?" })),
        shared: h.shared,
        held_documents: self && held.length ? { [self.id]: held } : {},
      });
      onResult(res.result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const setMember = (m: HMember) => onHousehold({ ...hh, members: hh.members.map((x) => (x.id === m.id ? m : x)) });

  const answer = (q: HQuestion, value: unknown) => {
    const next: HouseholdInput = q.member_id
      ? {
          ...hh,
          members: hh.members.map((m) => (m.id === q.member_id ? { ...m, profile: { ...m.profile, [q.field]: value } } : m)),
        }
      : { ...hh, shared: { ...hh.shared, [q.field]: value } };
    onHousehold(next);
    void check(next);
  };

  return (
    <div className="household">
      <div className="hero-card">
        <div className="hero-icon">
          <IconUsers size={26} />
        </div>
        <div className="hero-text">
          <h2>{t("householdTitle", lang)}</h2>
          <p>{t("householdHint", lang)}</p>
        </div>
      </div>

      <section className="card members-editor" aria-labelledby="members-title">
        <h2 id="members-title">{t("members", lang)}</h2>
        <ul>
          {hh.members.map((m) => (
            <MemberRow
              key={m.id}
              m={m}
              lang={lang}
              onChange={setMember}
              onRemove={
                m.relation === "self" ? undefined : () => onHousehold({ ...hh, members: hh.members.filter((x) => x.id !== m.id) })
              }
            />
          ))}
        </ul>
        <div className="actions">
          <button
            type="button"
            className="ghost"
            disabled={hh.members.length >= 20}
            onClick={() =>
              onHousehold({ ...hh, members: [...hh.members, { id: memberId(), name: "", relation: "other", profile: {} }] })
            }
          >
            <IconPlus size={18} /> {t("addMember", lang)}
          </button>
          <button type="button" className="primary" disabled={busy} onClick={() => void check()}>
            <IconUsers size={18} /> {busy ? t("loading", lang) : t("checkFamily", lang)}
          </button>
        </div>
      </section>

      {error && (
        <p className="alert alert-error" role="alert">
          <IconAlert size={18} /> {errorText(error, lang)}
        </p>
      )}
      {family.householdResult && (
        <HouseholdResultView result={family.householdResult} household={hh} lang={lang} onAnswer={answer} busy={busy} />
      )}
    </div>
  );
}

/** Banner linking to the household check (shown on Results). */
export function HouseholdCta({ lang }: { lang: Lang }) {
  return (
    <a className="household-cta" href="#household">
      <span className="hero-icon" aria-hidden="true">
        <IconUsers size={22} />
      </span>
      <span>
        <strong>{t("householdCta", lang)} →</strong>
        <small>{t("householdCtaHint", lang)}</small>
      </span>
    </a>
  );
}
