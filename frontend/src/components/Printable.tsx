import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Renders its children outside the app (directly in <body>) and, while mounted, makes the
 * printer show only them: `@media print` hides #root when the body has `has-print-root`.
 *
 * - `onScreen`: also visible on screen (an overlay such as the proof card); otherwise it is
 *   print-only (a checklist that never appears on screen).
 * - `auto`: print as soon as it is rendered, then call `onDone` when the dialog closes.
 */
export function PrintPortal({
  children,
  className = "",
  onScreen = false,
  auto = false,
  onDone,
  label,
}: {
  children: ReactNode;
  className?: string;
  onScreen?: boolean;
  auto?: boolean;
  onDone?: () => void;
  label?: string;
}) {
  useEffect(() => {
    document.body.classList.add("has-print-root");
    return () => document.body.classList.remove("has-print-root");
  }, []);

  // the latest onDone, so a new callback on re-render does not print again
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!auto) return;
    const done = () => doneRef.current?.();
    window.addEventListener("afterprint", done);
    const id = window.setTimeout(() => window.print?.(), 50);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("afterprint", done);
    };
  }, [auto]);

  return createPortal(
    <div
      className={`print-root ${onScreen ? "on-screen" : ""} ${className}`}
      role={onScreen ? "dialog" : undefined}
      aria-modal={onScreen ? true : undefined}
      aria-label={label}
    >
      {children}
    </div>,
    document.body,
  );
}
