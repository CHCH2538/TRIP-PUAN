import { describe, expect, it } from "vitest";
import { countdownOf, type CountdownMember, type CountdownSlip } from "./countdown";

// SUC-116. The window is 20:00 Bangkok to 20:00: 13:00 UTC on 9 Dec to 13:00 UTC on 10 Dec.
const window = { start: new Date("2026-12-09T13:00:00.000Z"), end: new Date("2026-12-10T13:00:00.000Z") };
const TODAY = "2026-12-10T05:00:00.000Z";
const YESTERDAY = "2026-12-09T05:00:00.000Z";
const LATER = "2026-12-10T13:00:00.000Z";

const members = (count: number, over: Record<string, Partial<CountdownMember>> = {}): CountdownMember[] =>
  Array.from({ length: count }, (_, i) => ({ memberId: `m${i + 1}`, owedSatang: 150_000, paidSatang: 0, ...over[`m${i + 1}`] }));
const slip = (memberId: string, sentAt: string | null, status = "waiting"): CountdownSlip => ({ memberId, sentAt, status });
const of = (list: CountdownMember[], ...slips: CountdownSlip[]) => countdownOf({ members: list, slips, window });

describe("countdownOf", () => {
  it("counts who sent a first Slip in the window, everyone who has sent, and who is left", () => {
    expect(of(members(6), slip("m1", YESTERDAY), slip("m2", YESTERDAY, "confirmed"), slip("m3", TODAY), slip("m4", TODAY))).toEqual({
      newCount: 2,
      sentCount: 4,
      leftCount: 2,
      memberCount: 6,
    });
  });

  it("a rejected Slip still counts as sent, on the day and after it", () => {
    expect(of(members(4), slip("m1", TODAY, "rejected"))).toMatchObject({ newCount: 1, sentCount: 1, leftCount: 3 });
    expect(of(members(4), slip("m1", YESTERDAY, "rejected"), slip("m2", TODAY))).toMatchObject({ newCount: 1, sentCount: 2, leftCount: 2 });
  });

  it("a second Slip from the same Member is nobody new: sent again after a reject, or the rest of a part payment", () => {
    expect(of(members(4), slip("m1", YESTERDAY, "rejected"), slip("m1", TODAY))).toBeNull();
    expect(of(members(4), slip("m1", TODAY, "rejected"), slip("m1", TODAY))).toMatchObject({ newCount: 1, sentCount: 1 });
  });

  it("someone who paid in full by hand is not left, and is not news; part paid by hand is still left", () => {
    expect(of(members(4, { m2: { paidSatang: 150_000 } }), slip("m1", TODAY))).toMatchObject({ newCount: 1, sentCount: 2, leftCount: 2 });
    expect(of(members(4, { m2: { paidSatang: 50_000 } }), slip("m1", TODAY))).toMatchObject({ sentCount: 1, leftCount: 3 });
    expect(of(members(4, { m2: { paidSatang: 150_000 } }))).toBeNull();
  });

  it("says nothing with nobody left (the celebration card is next), or nobody new", () => {
    expect(of(members(3), slip("m1", YESTERDAY), slip("m2", TODAY), slip("m3", TODAY))).toBeNull();
    expect(of(members(3), slip("m1", YESTERDAY))).toBeNull();
    expect(of(members(3))).toBeNull();
  });

  it("says nothing when fewer than 3 Members owe: one Slip would say who. Exempt Members don't count", () => {
    expect(of(members(2), slip("m1", TODAY))).toBeNull();
    expect(of(members(4, { m3: { owedSatang: 0 }, m4: { owedSatang: 0 } }), slip("m1", TODAY))).toBeNull();
    expect(of(members(3), slip("m1", TODAY))).not.toBeNull();
    expect(of(members(4, { m4: { owedSatang: 0 } }), slip("m4", TODAY))).toBeNull();
  });

  it("a draft was never sent, and a Slip from 20:00 on is tomorrow's", () => {
    expect(of(members(4), slip("m1", null, "draft"))).toBeNull();
    expect(of(members(4), slip("m1", LATER))).toBeNull();
    expect(of(members(4), slip("m1", LATER), slip("m2", TODAY))).toMatchObject({ newCount: 1, sentCount: 1, leftCount: 3 });
    // 20:00:00 the day before is in the window.
    expect(of(members(4), slip("m1", "2026-12-09T13:00:00.000Z"))).toMatchObject({ newCount: 1 });
  });

  it("ignores a Slip from someone no longer in the Trip", () => {
    expect(of(members(4), slip("gone", TODAY))).toBeNull();
  });
});
