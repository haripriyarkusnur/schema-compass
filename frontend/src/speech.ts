// Read-aloud with the browser's built-in speech synthesis (no API, no cost).
// A language is offered only if the device has a voice for it: reading Kannada text
// with an English voice would be worse than no button at all.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Lang } from "./types";

const BCP47: Record<Lang, string> = { en: "en-IN", hi: "hi-IN", kn: "kn-IN" };

function synth(): SpeechSynthesis | null {
  return typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
}

/** Best voice for a language: exact region first (hi-IN), then any of the language (hi-*). */
export function pickVoice(voices: SpeechSynthesisVoice[], lang: Lang): SpeechSynthesisVoice | null {
  const want = BCP47[lang].toLowerCase();
  const norm = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-").toLowerCase();
  return (
    voices.find((v) => norm(v) === want) ??
    voices.find((v) => norm(v).split("-")[0] === lang) ??
    null
  );
}

/** Turn a formatted reply into speakable text: drop list markers, pause between lines. */
export function speakable(text: string): string {
  return text
    .split("\n")
    .map((l) => l.replace(/^\s*(-|\d+\.)\s+/, "").trim())
    .filter(Boolean)
    .map((l) => (/[.?!:।]$/.test(l) ? l : `${l}.`))
    .join(" ");
}

function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => synth()?.getVoices() ?? []);
  useEffect(() => {
    const s = synth();
    if (!s) return;
    const load = () => setVoices(s.getVoices());
    load();
    s.addEventListener?.("voiceschanged", load);
    return () => s.removeEventListener?.("voiceschanged", load);
  }, []);
  return voices;
}

// Which text is being read right now (one at a time, app-wide).
let speakingId: string | null = null;
const listeners = new Set<() => void>();
const setSpeaking = (id: string | null) => {
  speakingId = id;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useSpeech(lang: Lang) {
  const voices = useVoices();
  const voice = pickVoice(voices, lang);
  const current = useSyncExternalStore(subscribe, () => speakingId);

  const stop = () => {
    synth()?.cancel();
    setSpeaking(null);
  };

  const speak = (id: string, text: string) => {
    const s = synth();
    if (!s || !voice) return;
    s.cancel();
    const u = new SpeechSynthesisUtterance(speakable(text));
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.92; // a little slower than default: easier to follow
    const done = () => {
      if (speakingId === id) setSpeaking(null);
    };
    u.onend = done;
    u.onerror = done;
    setSpeaking(id);
    s.speak(u);
  };

  return { supported: !!voice, speaking: (id: string) => current === id, speak, stop };
}
