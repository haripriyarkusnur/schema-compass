// Optional account: the same inputs a backup file holds, kept on the server too, so they
// open on another phone. The browser copy stays the working copy; this only syncs it.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type AccountUser } from "./api";
import { newFamily, newId, type Family } from "./families";
import type { OfflineKB } from "./offline/engine";
import { isNetworkError } from "./offline/store";
import { backupOf, readBackup, savedFamily } from "./share";
import type { Lang } from "./types";

const BASE_KEY = "sc-account-base";
const SAVE_AFTER_MS = 1200;

/** What each family looked like when this device and the account last agreed: id -> content. */
export type Base = Record<string, string>;
interface Synced {
  email: string;
  rev: number;
  items: Base;
}

const canon = (x: unknown): string =>
  JSON.stringify(x, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );

export const contentOf = (f: Family): string => canon(savedFamily(f));
export const contents = (fs: Family[]): Base => Object.fromEntries(fs.filter((f) => !f.example).map((f) => [f.id, contentOf(f)]));

/** A family nobody has entered anything for yet. */
export const isBlank = (f: Family): boolean =>
  !Object.keys({ ...f.last?.profile, ...f.pendingSync }).length &&
  !Object.keys(f.applications ?? {}).length &&
  !Object.keys(f.documents ?? {}).length &&
  !f.household;

/**
 * Three-way merge of this device, the account, and the last state both agreed on.
 * A change or deletion on one side is taken; if both sides changed the same family,
 * both versions are kept so no answer is lost.
 */
export function merge(local: Family[], base: Base, remote: Family[]): Family[] {
  const out: Family[] = [];
  for (const f of local) {
    if (f.example) {
      out.push(f);
      continue;
    }
    const r = remote.find((x) => x.id === f.id);
    const mine = contentOf(f);
    if (!r) {
      const deletedElsewhere = f.id in base && mine === base[f.id];
      if (!deletedElsewhere && !(isBlank(f) && remote.length)) out.push(f);
      continue;
    }
    const theirs = contentOf(r);
    if (mine === theirs || theirs === base[f.id]) out.push(f);
    else if (mine === base[f.id] || isBlank(f)) out.push(r);
    else out.push(f, { ...r, id: newId("f"), label: `${r.label} (2)` });
  }
  for (const r of remote) {
    if (local.some((f) => f.id === r.id)) continue;
    const deletedHere = r.id in base && contentOf(r) === base[r.id];
    if (!deletedHere) out.push(r);
  }
  return out;
}

const same = (a: Base, b: Base) => canon(a) === canon(b);

function readSynced(email: string): Synced {
  try {
    const s = JSON.parse(localStorage.getItem(BASE_KEY) ?? "null") as Synced | null;
    if (s && s.email === email) return s;
  } catch {
    /* start again from the account's copy */
  }
  return { email, rev: 0, items: {} };
}

/** Signing out clears this, so it is only there while someone's account is on this device. */
export const signedInBefore = () => localStorage.getItem(BASE_KEY) !== null;

export type SaveState = "saved" | "saving" | "failed";

export function useAccount(
  families: Family[],
  setFamilies: (fn: (cur: Family[]) => Family[]) => void,
  kb: OfflineKB | null,
  lang: Lang,
  meLabel: string,
) {
  const [user, setUser] = useState<AccountUser | null>(null);
  const [checked, setChecked] = useState(false);
  const [away, setAway] = useState(false); // the server could not be asked who is signed in
  const [ready, setReady] = useState(false); // the account's copy has been merged in
  const [state, setState] = useState<SaveState>("saved");
  const [retry, setRetry] = useState(0);
  const synced = useRef<Synced | null>(null);
  const busy = useRef(false);
  const latest = useRef(families);
  latest.current = families;
  const ctx = useRef({ kb, lang, meLabel });
  ctx.current = { kb, lang, meLabel };

  const agree = (s: Synced) => {
    synced.current = s;
    localStorage.setItem(BASE_KEY, JSON.stringify(s));
  };

  const pull = useCallback(
    async (email: string) => {
      const { rev, data } = await api.accountData();
      const { kb, lang, meLabel } = ctx.current;
      const remote = data ? readBackup(JSON.stringify(data), kb, lang, true) : [];
      const base = readSynced(email).items;
      setFamilies((cur) => {
        const next = merge(cur, base, remote);
        return next.length ? next : [newFamily(meLabel)];
      });
      agree({ email, rev, items: contents(remote) });
      setReady(true);
    },
    [setFamilies],
  );

  const open = useCallback(
    async (u: AccountUser) => {
      // The app opens for this person only after their saved answers are in place.
      try {
        await pull(u.email);
      } catch {
        setState("failed");
      }
      setAway(false);
      setUser(u);
    },
    [pull],
  );

  // Already signed in from an earlier visit?
  const ask = useCallback(
    () =>
      api
        .me()
        .then((r) => (r.user ? open(r.user) : setAway(false)))
        .catch((e) => setAway(isNetworkError(e)))
        .finally(() => setChecked(true)),
    [open],
  );
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void ask();
  }, [ask]);
  useEffect(() => {
    if (!away) return;
    const again = () => void ask();
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [away, ask]);

  /** Save now if anything changed. True when the account holds everything on this device. */
  const save = useCallback(async (): Promise<boolean> => {
    const s = synced.current;
    if (!s || busy.current) return false;
    const now = latest.current;
    const items = contents(now);
    if (same(items, s.items)) {
      setState("saved");
      return true;
    }
    busy.current = true;
    setState("saving");
    try {
      const { rev } = await api.saveAccountData(s.rev, backupOf(now));
      agree({ ...s, rev, items });
      setState("saved");
      return true;
    } catch (e) {
      const m = (e as Error).message;
      if (m.startsWith("401")) {
        setUser(null); // the session ended; answers are still in this browser
        setReady(false);
        synced.current = null;
      } else if (m.startsWith("409")) {
        await pull(s.email).catch(() => setState("failed"));
      } else setState("failed");
      return false;
    } finally {
      busy.current = false;
      setRetry((n) => n + 1); // something may have changed while saving
    }
  }, [pull]);

  useEffect(() => {
    if (!user || !ready || !synced.current || same(contents(families), synced.current.items)) return;
    // After a failure, wait for the next change or the connection instead of hammering.
    const id = window.setTimeout(() => void save(), state === "failed" ? 15_000 : SAVE_AFTER_MS);
    return () => window.clearTimeout(id);
  }, [user, ready, families, retry, save, state]);

  // The first merge failed (no connection): try again when it is back.
  useEffect(() => {
    if (!user || ready) return;
    const again = () => void open(user);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [user, ready, open]);

  return {
    user,
    /** May use the app: signed in, or offline on a device where someone signed in before. */
    allowed: !!user || (away && signedInBefore()),
    checked,
    state,
    save,
    signUp: async (name: string, email: string, password: string) => open((await api.signUp(name, email, password)).user),
    signIn: async (email: string, password: string) => open((await api.signIn(email, password)).user),
  };
}

export type Account = ReturnType<typeof useAccount>;
export { isNetworkError };
