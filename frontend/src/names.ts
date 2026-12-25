import { sentence } from "./dataText";
import type { Lang } from "./types";

/** "Pradhan Mantri Kisan Samman Nidhi (PM-KISAN)" -> "PM-KISAN". */
export function shortName(name: string): string {
  const m = name.match(/\(([^()]+)\)\s*$/);
  return m ? m[1] : name;
}

/** Rule explanations are made in English and name the stored field ("your is_indian_citizen: yes"). */
export function plainRule(text: string, lang: Lang = "en"): string {
  return sentence(text, lang).replace(/\(your [a-z]+(?:_[a-z]+)+: /, "(your answer: ");
}

/** A met rule without its "Meets:" in front, for lists that show a tick instead. */
export const metRule = (text: string, lang: Lang) => plainRule(text, lang).replace(/^(Meets|शर्त पूरी|ಷರತ್ತು ಪೂರೈಸಿದೆ):\s*/, "");
