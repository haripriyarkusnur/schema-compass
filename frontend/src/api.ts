import type {
  ChatResponse,
  Diagnosis,
  DocumentInfo,
  FieldInfo,
  HouseholdInput,
  HouseholdResult,
  Lang,
  Plan,
  PlainResult,
  Preflight,
  ScanResult,
  SchemeSummary,
  SourceAnswer,
  Understanding,
} from "./types";

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? "/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* not JSON */
    }
    throw new Error(`${res.status}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

export interface AccountUser {
  name: string;
  email: string;
}

export const api = {
  me: () => request<{ user: AccountUser | null }>("/auth/me"),
  signUp: (name: string, email: string, password: string) =>
    request<{ user: AccountUser }>("/auth/signup", { method: "POST", body: JSON.stringify({ name, email, password }) }),
  signIn: (email: string, password: string) =>
    request<{ user: AccountUser }>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  signOut: () => request<{ user: null }>("/auth/logout", { method: "POST" }),
  accountData: () => request<{ rev: number; data: unknown }>("/account/data"),
  saveAccountData: (base_rev: number, data: unknown) =>
    request<{ rev: number }>("/account/data", { method: "PUT", body: JSON.stringify({ base_rev, data }) }),
  deleteAccount: () => request<{ deleted: boolean }>("/account", { method: "DELETE" }),
  chat: (session_id: string, message: string, language: Lang, answers: Record<string, unknown> = {}, saved_profile: Record<string, unknown> = {}) =>
    request<ChatResponse>("/chat", {
      method: "POST",
      body: JSON.stringify({ session_id, message, language, answers, saved_profile }),
    }),
  forget: (session_id: string) => request<{ deleted: boolean }>(`/chat/${encodeURIComponent(session_id)}`, { method: "DELETE" }),
  plan: (scheme_ids: string[], held_documents: string[]) =>
    request<{ plan: Plan; notice: string }>("/plan", {
      method: "POST",
      body: JSON.stringify({ scheme_ids, held_documents }),
    }),
  documents: () => request<{ documents: DocumentInfo[] }>("/documents"),
  preflight: (
    documents: { doc_type?: string; subject?: string; text?: string; fields?: Record<string, string> }[],
    scheme_ids: string[],
  ) =>
    request<{ preflight: Preflight; extracted: unknown[]; notice: string }>("/documents/preflight", {
      method: "POST",
      body: JSON.stringify({ documents, scheme_ids }),
    }),
  fields: () => request<{ fields: FieldInfo[] }>("/fields"),
  household: (household: HouseholdInput & { held_documents?: Record<string, string[]> }) =>
    request<{ result: HouseholdResult; notice: string }>("/household", {
      method: "POST",
      body: JSON.stringify({ household }),
    }),
  schemes: () => request<{ schemes: SchemeSummary[] }>("/schemes"),
  diagnose: (message: string, language: Lang, scheme_id?: string) =>
    request<{ diagnosis: Diagnosis; notice: string }>("/diagnose", {
      method: "POST",
      body: JSON.stringify({ message, language, scheme_id: scheme_id || null }),
    }),
  offlineBundle: () => request<import("./offline/types").BundleResponse>("/offline/bundle"),
  scamCheck: (message: string, language: Lang) =>
    request<{ check: import("./offline/scam").ScamCheck; notice: string }>("/scam-check", {
      method: "POST",
      body: JSON.stringify({ message, language }),
    }),
  health: () => request<{ status: string; llm_configured: boolean; llm_model: string | null; sources_indexed?: boolean }>("/health"),
  // AI features
  understand: (message: string, language: Lang, pending: string[] = []) =>
    request<Understanding>("/ai/understand", {
      method: "POST",
      body: JSON.stringify({ message, language, pending }),
    }),
  explainPlain: (scheme_id: string, profile: Record<string, unknown>, held_documents: string[], language: Lang) =>
    request<PlainResult>("/ai/explain", {
      method: "POST",
      body: JSON.stringify({ scheme_id, profile, held_documents, language }),
    }),
  ask: (scheme_id: string, question: string, language: Lang) =>
    request<{ answer: SourceAnswer; query: string }>("/ai/ask", {
      method: "POST",
      body: JSON.stringify({ scheme_id, question, language }),
    }),
  scan: (image_base64: string, media_type: string, doc_type?: string) =>
    request<ScanResult>("/ai/scan", {
      method: "POST",
      body: JSON.stringify({ image_base64, media_type, doc_type: doc_type || null }),
    }),
};
