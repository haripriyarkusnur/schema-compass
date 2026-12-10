// The browser's offline engine and scam check must give exactly the answers the Python
// originals give. fixtures.json is written by scripts/export_offline.py from Python;
// the backend test suite fails when it is stale.
import fixtures from "../offline/fixtures.json";
import {
  OfflineKB,
  coerce,
  deadlines,
  evaluateAll,
  groupByStatus,
  nearMisses,
  rankMissingFields,
} from "../offline/engine";
import { checkMessage } from "../offline/scam";
import type { Bundle } from "../offline/types";

const bundle = fixtures.bundle as unknown as Bundle;
const kb = new OfflineKB(bundle);
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));

describe("offline engine parity with the Python rule engine", () => {
  it.each(fixtures.engine.map((c, i) => [i, c] as const))("profile #%i", (_i, c) => {
    const profile = c.profile as Record<string, unknown>;
    const ds = evaluateAll(kb, profile, c.held);
    expect(plain(ds)).toEqual(c.decisions);
    expect(plain(deadlines(kb, profile, ds))).toEqual(c.deadlines);
    expect(plain(nearMisses(kb, profile))).toEqual(c.near_misses);
    expect(rankMissingFields(groupByStatus(ds).needs_info)).toEqual(c.ranked_missing);
  });

  it("covers every scheme", () => {
    expect(fixtures.engine.length).toBeGreaterThan(30);
    expect(evaluateAll(kb, {}).length).toBe(bundle.schemes.length);
  });
});

describe("answer coercion parity", () => {
  it.each(fixtures.coerce.map((c) => [c.field, c.raw, c] as const))("%s = %j", (field, raw, c) => {
    const spec = kb.fields.get(field);
    let got: { ok: boolean; value?: unknown };
    try {
      if (!spec) throw new Error("unknown field");
      got = { ok: true, value: coerce(spec, raw) };
    } catch {
      got = { ok: false };
    }
    expect(got.ok).toBe(c.ok);
    if (c.ok) expect(got.value).toEqual((c as { value: unknown }).value);
  });
});

describe("scam check parity with the Python checker", () => {
  it.each(fixtures.scam.map((c) => [c.message.slice(0, 50), c] as const))("%s", (_m, c) => {
    if (!c.message.trim()) return;
    const r = checkMessage(bundle.scams!, bundle.channels, c.message);
    expect(r.risk).toBe(c.risk);
    expect(r.flags.map((f) => ({ id: f.id, evidence: f.evidence }))).toEqual(c.flags);
    expect(r.links).toEqual(c.links);
  });

  it("never calls a message safe and always lists 1930", () => {
    const r = checkMessage(bundle.scams!, bundle.channels, "Hello, how are you?");
    expect(r.risk).toBe("none_found");
    expect(r.report.some((c) => c.phone === "1930")).toBe(true);
    expect(r.advice.length).toBeGreaterThan(0);
  });
});
