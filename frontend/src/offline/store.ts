// Keeps a copy of the offline bundle (schemes, rules, questions, scam signs, report
// channels) in this browser, refreshed whenever the server is reachable, and tracks
// whether we are online. Everything the offline features need comes from here.

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { OfflineKB } from "./engine";
import type { BundleResponse } from "./types";

export const BUNDLE_KEY = "sc-offline-bundle";

export function readBundle(): BundleResponse | null {
  try {
    const raw = localStorage.getItem(BUNDLE_KEY);
    return raw ? (JSON.parse(raw) as BundleResponse) : null;
  } catch {
    return null;
  }
}

export function useOffline() {
  const [saved, setSaved] = useState<BundleResponse | null>(readBundle);
  const [online, setOnline] = useState<boolean>(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));

  const refresh = useCallback(async () => {
    try {
      const b = await api.offlineBundle();
      setOnline(true);
      setSaved((cur) => {
        if (cur?.version === b.version) return cur;
        try {
          localStorage.setItem(BUNDLE_KEY, JSON.stringify(b));
        } catch {
          /* storage full: keep using it in memory */
        }
        return b;
      });
    } catch {
      /* unreachable: keep the saved copy */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const up = () => {
      setOnline(true);
      void refresh();
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, [refresh]);

  const kb = useMemo(() => (saved ? new OfflineKB(saved.bundle) : null), [saved]);
  return { kb, bundle: saved?.bundle ?? null, version: saved?.version ?? null, online, setOnline, refresh };
}

/** A fetch that failed because the server or network is unreachable (not a 4xx/5xx). */
export function isNetworkError(e: unknown): boolean {
  const m = (e as Error)?.message ?? "";
  return e instanceof TypeError || /failed to fetch|network|load failed|^50[234]:/i.test(m);
}
