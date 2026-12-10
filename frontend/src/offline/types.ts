// Shape of GET /offline/bundle (the MCP tool get_offline_bundle): everything the
// browser needs to decide eligibility and check messages without a connection.

import type { Source } from "../types";

export type LocalText = Record<string, string>;

export interface BRule {
  id: string;
  field: string;
  op: "eq" | "ne" | "in" | "not_in" | "lt" | "lte" | "gt" | "gte" | "is_true" | "is_false";
  value?: unknown;
  description: string;
  fixable: boolean;
  applies_to?: string;
  source: Source;
}

export interface BScheme {
  id: string;
  name: string;
  benefit: string;
  verified: boolean;
  level?: "central" | "state";
  state?: string | null;
  rules: BRule[];
  required_documents: string[];
  prerequisite_schemes: string[];
  conflicts_with: string[];
  source: Source;
}

export interface BField {
  id: string;
  type: "int" | "float" | "bool" | "str" | "enum";
  description?: string;
  choices?: string[] | null;
  question?: LocalText;
  scope?: "person" | "household";
  increases_yearly?: boolean;
  derive?: unknown;
}

export interface BDocument {
  id: string;
  name: string;
  requires_documents: string[];
}

export interface BScamFlag {
  id: string;
  severity: "high" | "medium" | "low";
  title: LocalText;
  why: LocalText;
  phrases: Record<string, string[]>;
  verified: boolean;
}

export interface BLinkFlag {
  id: "short" | "lookalike" | "unofficial";
  severity: "high" | "medium" | "low";
  title: LocalText;
  why: LocalText;
}

export interface BScams {
  flags: BScamFlag[];
  link_flags: BLinkFlag[];
  official_suffixes: string[];
  short_link_hosts: string[];
  lookalike_words: string[];
  negations: string[];
  advice: LocalText[];
}

export interface BChannel {
  id: string;
  name: LocalText;
  how: LocalText;
  url: string | null;
  phone: string | null;
  use_for: string[];
  verified: boolean;
  last_checked?: string | null;
}

export interface Bundle {
  schemes: BScheme[];
  fields: BField[];
  documents: BDocument[];
  scams: BScams | null;
  channels: BChannel[];
}

export interface BundleResponse {
  version: string;
  bundle: Bundle;
  notice: string;
}
