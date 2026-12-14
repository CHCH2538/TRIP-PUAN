import { describe, expect, it } from "vitest";
import { MAX_CREATE_TRIP_COLLECTIONS, plannedCollections, type PlannedRound } from "./planned-rounds";

const once = (dueDate: string, amountSatang = 100_000): PlannedRound => ({ repeat: "once", amountSatang, dueDate, untilDate: null, targetSatang: null });
const weekly = (over: Partial<PlannedRound> = {}): PlannedRound => ({
  repeat: "weekly",
  amountSatang: 50_000,
  dueDate: "2027-01-01",
  untilDate: "2027-01-22",
  targetSatang: null,
  ...over,
});

describe("plannedCollections (SUC-111)", () => {
  it("keeps one-off rounds as they are, with no plan", () => {
    expect(plannedCollections([once("2027-01-10"), once("2027-02-10", 200_000)])).toEqual({
      ok: true,
      collections: [
        { dueDate: "2027-01-10", amountSatang: 100_000, round: 0, plan: null },
        { dueDate: "2027-02-10", amountSatang: 200_000, round: 1, plan: null },
      ],
    });
  });

  it("expands a repeating round in place, in round order", () => {
    const result = plannedCollections([once("2027-01-10"), weekly(), once("2027-03-01")]);
    expect(result.ok && result.collections.map((c) => [c.dueDate, c.round, c.plan?.index ?? null, c.plan?.count ?? null])).toEqual([
      ["2027-01-10", 0, null, null],
      ["2027-01-01", 1, 0, 4],
      ["2027-01-08", 1, 1, 4],
      ["2027-01-15", 1, 2, 4],
      ["2027-01-22", 1, 3, 4],
      ["2027-03-01", 2, null, null],
    ]);
  });

  it("monthly rounds stop at the target, the last asking what's left", () => {
    const result = plannedCollections([{ repeat: "monthly", amountSatang: 100_000, dueDate: "2027-01-31", untilDate: null, targetSatang: 250_000 }]);
    expect(result.ok && result.collections.map((c) => [c.dueDate, c.amountSatang, c.plan?.cadence])).toEqual([
      ["2027-01-31", 100_000, "monthly"],
      ["2027-02-28", 100_000, "monthly"],
      ["2027-03-31", 50_000, "monthly"],
    ]);
  });

  it("names each round's plan problem", () => {
    expect(plannedCollections([once("2027-01-10"), weekly({ untilDate: null })])).toEqual({ ok: false, problems: [{ round: 1, path: "stop", code: "required" }] });
    expect(plannedCollections([weekly({ untilDate: "2026-12-31" })])).toEqual({ ok: false, problems: [{ round: 0, path: "untilDate", code: "before_first" }] });
    expect(plannedCollections([weekly({ untilDate: "2027-12-31" })])).toEqual({ ok: false, problems: [{ round: 0, path: "stop", code: "too_many" }] });
  });

  it("refuses a fourth repeating round", () => {
    expect(plannedCollections([weekly(), weekly(), weekly(), weekly(), once("2027-01-10")])).toEqual({
      ok: false,
      problems: [{ round: 3, path: "stop", code: "too_many_plans" }],
    });
  });

  it("refuses more Collections than one save holds, on the last repeating round", () => {
    const long = weekly({ untilDate: "2027-06-11" }); // 24 weeks
    const ok = plannedCollections([long, weekly({ untilDate: "2027-06-04" })]); // 24 + 23 = 47
    expect(ok.ok && ok.collections.length).toBe(MAX_CREATE_TRIP_COLLECTIONS);
    expect(plannedCollections([long, long, once("2027-01-10")])).toEqual({ ok: false, problems: [{ round: 1, path: "stop", code: "too_big" }] });
  });
});
