import { useId } from "react";
import { t } from "../i18n";
import { useSpeech } from "../speech";
import type { Lang } from "../types";
import { IconStop, IconVolume } from "./icons";

/** 🔊 button that reads `text` aloud; hidden when the device has no voice for `lang`. */
export function ReadAloud({ text, lang, className = "" }: { text: string; lang: Lang; className?: string }) {
  const id = useId();
  const { supported, speaking, speak, stop } = useSpeech(lang);
  if (!supported || !text.trim()) return null;
  const on = speaking(id);
  return (
    <button
      type="button"
      className={`read-aloud ${on ? "on" : ""} ${className}`}
      onClick={() => (on ? stop() : speak(id, text))}
      aria-label={on ? t("stopReading", lang) : t("readAloud", lang)}
      aria-pressed={on}
      title={on ? t("stopReading", lang) : t("readAloud", lang)}
    >
      {on ? <IconStop size={16} /> : <IconVolume size={16} />}
    </button>
  );
}
