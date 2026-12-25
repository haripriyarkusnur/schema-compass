import { useEffect, useId, useMemo, useRef, useState } from "react";
import { lifeEvents, lifeMap, MAX_AGE } from "../explore";
import { t } from "../i18n";
import { shortName } from "../names";
import type { OfflineKB } from "../offline/engine";
import type { Lang } from "../types";

const C = 250; // centre of the 500 x 500 drawing
const SWEEP = 270; // ages run over three quarters; the empty quarter holds the names
const INNER = 50;
const OUTER = 218;
const START_AGE = 38;

const angle = (age: number) => (age / MAX_AGE) * SWEEP;
const point = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)].map((n) => n.toFixed(2)).join(" ");
};
const arc = (r: number, from: number, to: number) =>
  `M ${point(r, from)} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${point(r, to)}`;

/**
 * The logo's compass as a working dial: each ring is one scheme, drawn over the ages its
 * rules allow, and the needle is a person's age. The arcs come from the same rule engine
 * as the results, asked about age alone.
 */
export function AgeDial({ kb, lang, still = false }: { kb: OfflineKB | null; lang: Lang; still?: boolean }) {
  const [age, setAge] = useState(START_AGE);
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const rows = useMemo(() => (kb ? lifeMap(kb, {}) : []), [kb]);
  const rings = useMemo(
    () =>
      rows
        .map((r) => {
          const open = r.byAge.map((s) => s !== "ineligible");
          const from = open.indexOf(true);
          return { id: r.scheme_id, name: shortName(r.scheme_name), open, from, to: open.lastIndexOf(true) };
        })
        .filter((r) => r.from >= 0)
        .sort((a, b) => a.from - b.from || b.to - a.to),
    [rows],
  );
  const next = useMemo(() => lifeEvents(rows, age).find((e) => e.kind === "closes"), [rows, age]);

  // One sweep of the needle when the rings arrive, unless motion is unwelcome.
  const touched = useRef(false);
  useEffect(() => {
    if (!rings.length || still || touched.current) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true) return;
    let frame = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      if (touched.current) return;
      const p = Math.min(1, (now - t0) / 1400);
      setAge(Math.round(START_AGE * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [rings.length, still]);

  const choose = (a: number) => {
    touched.current = true;
    setAge(Math.min(MAX_AGE, Math.max(0, Math.round(a))));
  };
  const point2age = (e: React.PointerEvent) => {
    const box = svg.current!.getBoundingClientRect();
    const x = e.clientX - box.left - box.width / 2;
    const y = e.clientY - box.top - box.height / 2;
    const deg = ((Math.atan2(y, x) * 180) / Math.PI + 450) % 360;
    choose(deg > SWEEP ? (deg > SWEEP + 45 ? 0 : MAX_AGE) : (deg / SWEEP) * MAX_AGE);
  };

  const gap = rings.length > 1 ? (OUTER - INNER) / (rings.length - 1) : 0;
  const open = rings.filter((r) => r.open[age]);

  return (
    <div className="dial">
      <svg
        ref={svg}
        viewBox="0 0 500 500"
        aria-hidden="true"
        onPointerDown={
          still
            ? undefined
            : (e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                point2age(e);
              }
        }
        onPointerMove={still ? undefined : (e) => e.buttons === 1 && point2age(e)}
      >
        {rings.map((r, i) => {
          const radius = OUTER - i * gap;
          const lit = r.open[age];
          return (
            <g key={r.id} className={lit ? "ring lit" : "ring"}>
              <path className="ring-track" d={arc(radius, 0, SWEEP)} />
              <path className="ring-open" d={arc(radius, angle(r.from), angle(r.to))} />
              {!still && (
                <text x={C - 10} y={C - radius + 3.8} textAnchor="end">
                  {r.name}
                </text>
              )}
            </g>
          );
        })}
        {!still &&
          [0, 15, 30, 45, 60, 75, 90].map((a) => {
            const [x, y] = point(OUTER + 19, angle(a)).split(" ").map(Number);
            return (
              <text key={a} className="dial-tick" x={x} y={y + 4} textAnchor="middle">
                {a}
              </text>
            );
          })}
        <g className="needle" transform={`rotate(${angle(age)} ${C} ${C})`}>
          <path d={`M ${C} ${C - OUTER - 6} L ${C + 9} ${C} L ${C - 9} ${C} Z`} />
          <path className="needle-tail" d={`M ${C} ${C + 34} L ${C + 9} ${C} L ${C - 9} ${C} Z`} />
          <circle cx={C} cy={C} r="4" />
        </g>
      </svg>
      {!still && (
        <div className="dial-panel">
          <div className="dial-age">
            <label htmlFor={id}>{t("dialAge", lang)}</label>
            <output htmlFor={id}>{age}</output>
            <input id={id} type="range" min={0} max={MAX_AGE} value={age} onChange={(e) => choose(Number(e.target.value))} />
          </div>
          {rings.length > 0 && (
            <>
              <p className="dial-count">{t("dialCount", lang, { n: open.length, m: rings.length })}</p>
              <ul className="dial-names">
                {rings.map((r) => (
                  <li key={r.id} className={r.open[age] ? "lit" : ""}>
                    {r.name}
                  </li>
                ))}
              </ul>
              <p className="dial-next">
                {next ? t("lifeCloses", lang, { name: shortName(next.scheme_name), n: next.inYears, age: next.age }) : t("dialNoClose", lang)}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
