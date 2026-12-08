import type {
  ChatResponse,
  Diagnosis,
  DocumentInfo,
  FieldInfo,
  HouseholdInput,
  HouseholdResult,
  Lang,
  Plan,
  Preflight,
  SchemeSummary,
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

export const api = {
  chat: (session_id: string, message: string, language: Lang, answers: Record<string, unknown> = {}) =>
    request<ChatResponse>("/chat", {
      method: "POST",
      body: JSON.stringify({ session_id, message, language, answers }),
    }),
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
  health: () => request<{ status: string; llm_configured: boolean }>("/health"),
};
