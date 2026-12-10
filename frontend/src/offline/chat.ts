// The chat turn, computed on this device when the backend cannot be reached. The rule
// engine port decides (same answers as the server); the reply is a fixed template, so
// nothing is guessed. Typed sentences cannot be understood offline (that needs the
// server's parser or a model), except a short answer to the one question asked.

import { t } from "../i18n";
import type { ChatResponse, FieldQuestion, Lang } from "../types";
import { OfflineKB, applyUpdates, deadlines, evaluateAll, groupByStatus, missingFields, nearMisses, rankMissingFields } from "./engine";

const MAX_QUESTIONS = 2;

export interface OfflineTurn {
  response: ChatResponse;
  /** Answers accepted this turn (to send to the server when back online). */
  accepted: Record<string, unknown>;
}

export function offlineChat(
  kb: OfflineKB,
  prev: ChatResponse | null,
  sessionId: string,
  message: string,
  answers: Record<string, unknown>,
  lang: Lang,
  notice: string,
): OfflineTurn {
  const updates = { ...answers };
  const pending = prev?.questions ?? [];
  let couldNotRead = false;
  if (message.trim()) {
    if (pending.length === 1) updates[pending[0].field] = message.trim();
    else couldNotRead = true;
  }
  const [profile, rejected] = applyUpdates(kb, prev?.profile ?? {}, updates);
  const accepted = Object.fromEntries(Object.keys(updates).filter((f) => !rejected.includes(f)).map((f) => [f, profile[f]]));
  const held = prev?.held_documents ?? [];
  const ds = evaluateAll(kb, profile, held);
  const g = groupByStatus(ds);

  const ranked = [...rejected.filter((f) => kb.fields.has(f)), ...rankMissingFields(g.needs_info).filter((f) => !rejected.includes(f))];
  const questions: FieldQuestion[] = ranked.slice(0, MAX_QUESTIONS).map((f) => {
    const spec = kb.fields.get(f);
    return {
      field: f,
      question: spec?.question?.[lang] || spec?.question?.en || spec?.description || f,
      type: spec?.type ?? "str",
      choices: spec?.choices ?? null,
    };
  });

  const parts = [t("offlineReply", lang)];
  if (couldNotRead) parts.push(t("offlineTyped", lang));
  for (const f of rejected) parts.push(t("offlineRejected", lang, { field: f }));
  if (Object.keys(profile).length) {
    parts.push(t("offlineSummary", lang, { e: g.eligible.length, n: g.needs_info.length, i: g.ineligible.length }));
  }
  if (questions.length) parts.push(t("offlineAsk", lang));

  return {
    accepted,
    response: {
      session_id: sessionId,
      reply: parts.join("\n\n"),
      language: lang,
      profile,
      held_documents: held,
      questions,
      results: {
        eligible: g.eligible,
        needs_info: g.needs_info,
        ineligible: g.ineligible,
        missing_fields: missingFields(ds).map((id) => ({ id })),
      },
      near_misses: Object.keys(profile).length ? nearMisses(kb, profile) : [],
      deadlines: deadlines(kb, profile),
      plan: prev?.plan ?? null,
      preflight: prev?.preflight ?? null,
      notice,
    },
  };
}
