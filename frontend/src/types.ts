// Shapes returned by the FastAPI backend (which relays the MCP server's JSON).

export type Lang = "en" | "hi" | "kn";
export type Status = "eligible" | "needs_info" | "ineligible";
export type Outcome = "pass" | "fail" | "unknown";

export interface Source {
  url: string;
  clause: string;
}

export interface RuleResult {
  rule_id: string;
  field: string;
  op: string;
  expected: unknown;
  actual: unknown;
  outcome: Outcome;
  explanation: string;
  fixable: boolean;
  source: Source;
}

export interface Decision {
  scheme_id: string;
  scheme_name: string;
  status: Status;
  verified: boolean;
  benefit: string;
  failed_rules: RuleResult[];
  missing_fields: string[];
  missing_documents: string[];
  trace: RuleResult[];
  source: Source;
}

export interface FieldQuestion {
  field: string;
  question: string;
  type: "int" | "float" | "bool" | "str" | "enum";
  choices: string[] | null;
}

export interface Results {
  eligible: Decision[];
  needs_info: Decision[];
  ineligible: Decision[];
  missing_fields: { id: string }[];
}

export interface NearMiss {
  scheme_id: string;
  scheme_name: string;
  failed_rule: RuleResult;
  fixable: boolean;
  unknown_fields?: string[];
}

export interface Deadline {
  scheme_id: string;
  scheme_name: string;
  rule_id: string;
  field: string;
  current: number;
  closes_at: number;
  years_left: number;
  urgency: "urgent" | "soon" | "later";
  description: string;
  verified: boolean;
  source: Source;
}

export interface PlanStep {
  order: number;
  kind: "obtain_document" | "enroll_prerequisite" | "apply";
  target_id: string;
  name: string;
  issued_by: string | null;
  office_url: string | null;
  depends_on: string[];
  for_schemes: string[];
  verified: boolean | null;
}

export interface Plan {
  steps: PlanStep[];
  conflicts: { a: string; b: string; message: string }[];
  skipped_documents: string[];
  skipped_schemes: string[];
}

export interface Finding {
  code: string;
  severity: "error" | "warning";
  field: string;
  documents: string[];
  values: unknown[];
  message: string;
}

export interface Preflight {
  ready_to_submit: boolean;
  findings: Finding[];
  missing_documents: string[];
  checked_documents: string[];
}

export interface ChatResponse {
  session_id: string;
  reply: string;
  language: Lang;
  profile: Record<string, unknown>;
  held_documents: string[];
  questions: FieldQuestion[];
  results: Results | null;
  near_misses: NearMiss[];
  deadlines?: Deadline[];
  plan: Plan | null;
  preflight: Preflight | null;
  notice: string;
}

export interface DocumentInfo {
  id: string;
  name: string;
  issued_by_name: string;
  fields: string[];
}

export interface FixStepOut {
  order: number;
  text: string;
  office: string | null;
  office_url: string | null;
  document: string | null;
  document_id: string | null;
}

export interface DiagnosisMatch {
  cause_id: string;
  title: string;
  stage: "application" | "payment";
  explanation: string;
  fix_steps: FixStepOut[];
  matched_phrases: string[];
  score: number;
  applies_to: string[];
  verified: boolean;
  source: Source;
}

export interface Diagnosis {
  message: string;
  recognized: boolean;
  matches: DiagnosisMatch[];
}

export interface SchemeSummary {
  id: string;
  name: string;
  verified: boolean;
  level?: "central" | "state";
  state?: string | null;
  benefit?: string;
}

export type Relation = "self" | "spouse" | "son" | "daughter" | "father" | "mother" | "other";

export interface HMember {
  id: string;
  name: string;
  relation: Relation;
  profile: Record<string, unknown>;
}

export interface HouseholdInput {
  members: HMember[];
  shared: Record<string, unknown>;
}

export interface HQuestion {
  field: string;
  type: FieldQuestion["type"] | null;
  choices: string[] | null;
  question: Record<string, string>;
  member_id: string | null;
}

export interface MemberResult {
  member_id: string;
  name: string;
  relation: Relation;
  profile: Record<string, unknown>;
  eligible: Decision[];
  needs_info: Decision[];
  ineligible: Decision[];
  deadlines: Deadline[];
  plan: Plan | null;
}

export interface HouseholdScheme {
  scheme_id: string;
  scheme_name: string;
  benefit: string;
  verified: boolean;
  status: Status;
  applicant: string | null;
  eligible_members: string[];
}

export interface HouseholdResult {
  members: MemberResult[];
  household_schemes: HouseholdScheme[];
  questions: HQuestion[];
  total_eligible: number;
}

export interface FieldInfo {
  id: string;
  type: FieldQuestion["type"] | null;
  choices: string[] | null;
  question: Record<string, string>;
  scope?: "person" | "household";
  derived?: boolean;
}

// ---- AI features (the LLM reads and explains; the rule engine decides)

export interface Proposal {
  field: string;
  value: unknown;
  evidence: string | null;
  question: string;
  type: string;
}

export interface Understanding {
  intent: "eligibility" | "plan" | "documents" | "explain" | "other";
  language: Lang;
  proposals: Proposal[];
  rejected: string[];
  held_documents: string[];
}

export interface PlainPoint {
  rule_id: string;
  outcome: Outcome;
  text: string;
  ai: boolean;
}

export interface PlainResult {
  scheme_id: string;
  status: Status;
  model: string;
  ok: boolean;
  reason?: string;
  summary?: string;
  points?: PlainPoint[];
  next_step?: string | null;
}

export interface Citation {
  index: number;
  url: string;
  section: string;
  snippet: string;
}

export interface SourceAnswer {
  answered: boolean;
  answer: string;
  citations: Citation[];
  mode: "llm" | "extractive" | "refused";
  refusal_reason: string | null;
}

export interface ScanResult {
  doc_type: string;
  subject: "applicant" | "child" | "other";
  fields: Partial<Record<"name" | "dob" | "gender" | "address", string>>;
  dropped: string[];
  transcript: string;
}
