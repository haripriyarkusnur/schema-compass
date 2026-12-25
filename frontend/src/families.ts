// Several independent profiles ("families") on one device, for helpers who apply on
// others' behalf (CSC operators, ASHA workers, a relative). Each family has its own
// backend session, so answers never mix. Everything stays in this browser's storage.
import { useCallback, useEffect, useState } from "react";
import type { ChatMessage } from "./components/ChatView";
import type { Application, HeldDoc } from "./tracker";
import type { ChatResponse, HouseholdInput, HouseholdResult, Plan } from "./types";

export interface Family {
  id: string;
  label: string;
  sessionId: string;
  messages: ChatMessage[];
  last: ChatResponse | null;
  plan: Plan | null;
  updatedAt: string;
  applications?: Record<string, Application>; // scheme id -> tracked application
  documents?: Record<string, HeldDoc>; // document id -> held (wallet)
  household?: HouseholdInput;
  householdResult?: HouseholdResult | null;
  example?: string; // id of the example this family was made from (examples.ts)
  pendingSync?: Record<string, unknown>; // answers given offline, sent when back online
}

const KEY = "sc-families";
const ACTIVE = "sc-active-family";

export function newId(prefix = "s") {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function newFamily(label: string): Family {
  return {
    id: newId("f"),
    label,
    sessionId: newId(),
    messages: [],
    last: null,
    plan: null,
    updatedAt: new Date().toISOString(),
  };
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Load families; on first run, adopt the single-profile data saved by older versions. */
export function loadFamilies(defaultLabel: string): Family[] {
  const saved = read<Family[]>(KEY);
  if (saved && saved.length) return saved;
  const f = newFamily(defaultLabel);
  const sessionId = read<string>("sc-session");
  if (sessionId) {
    f.sessionId = sessionId;
    f.messages = read<ChatMessage[]>("sc-messages") ?? [];
    f.last = read<ChatResponse>("sc-last");
    f.plan = f.last?.plan ?? null;
  }
  return [f];
}

/** Ticked plan steps are per family (keyed by its session). */
export const checkedKey = (sessionId: string) => `scheme-compass-plan-checked:${sessionId}`;

export function readChecked(sessionId: string): Record<string, boolean> {
  return read<Record<string, boolean>>(checkedKey(sessionId)) ?? {};
}

export function useFamilies(defaultLabel: string) {
  const [families, setFamilies] = useState<Family[]>(() => loadFamilies(defaultLabel));
  const [activeId, setActiveId] = useState<string>(() => {
    const id = read<string>(ACTIVE);
    return id && families.some((f) => f.id === id) ? id : families[0].id;
  });

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(families));
  }, [families]);
  useEffect(() => {
    localStorage.setItem(ACTIVE, JSON.stringify(activeId));
  }, [activeId]);

  /** Functional update of one family by id: safe when a reply arrives after switching. */
  const update = useCallback((id: string, fn: (f: Family) => Partial<Family>) => {
    setFamilies((fs) => fs.map((f) => (f.id === id ? { ...f, ...fn(f), updatedAt: new Date().toISOString() } : f)));
  }, []);

  const add = useCallback((label: string) => {
    const f = newFamily(label);
    setFamilies((fs) => [...fs, f]);
    setActiveId(f.id);
    return f;
  }, []);

  /** Families restored from a backup: added next to the existing ones, first one opened. */
  const addMany = useCallback((fs: Family[]) => {
    if (!fs.length) return;
    setFamilies((cur) => [...cur, ...fs]);
    setActiveId(fs[0].id);
  }, []);

  const remove = useCallback(
    (id: string) => {
      const target = families.find((f) => f.id === id);
      if (target) localStorage.removeItem(checkedKey(target.sessionId));
      const rest = families.filter((f) => f.id !== id);
      const next = rest.length ? rest : [newFamily(defaultLabel)];
      setFamilies(next);
      if (id === activeId || !rest.length) setActiveId(next[0].id);
    },
    [families, activeId, defaultLabel],
  );

  const active = families.find((f) => f.id === activeId) ?? families[0];
  return { families, active, activeId: active.id, setActiveId, setFamilies, update, add, addMany, remove };
}
