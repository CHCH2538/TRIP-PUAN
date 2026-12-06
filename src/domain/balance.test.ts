import { describe, expect, it } from "vitest";
import { memberBalances, type BalanceRecords } from "./balance";
import { poolWalletFigures } from "./pool-wallet";
import { splitEqually } from "./split";

/** Records with only payments and Pool expense shares: no Advance, pay-back or Side expense. */
const poolOnly = (records: Pick<BalanceRecords, "payments" | "shares">): BalanceRecords => ({ ...records, advances: [], repayments: [], sideExpenses: [] });
const NONE = { advancesSatang: 0, sideExpensesPaidSatang: 0, sidePaymentsSatang: 0, repaidSatang: 0 };

describe("memberBalances", () => {
  it("is what a Member paid in minus their shares: + is owed money, − owes", () => {
    const balances = memberBalances(
      ["a", "b"],
      poolOnly({
        payments: [
          { memberId: "a", satang: 1_000_000 },
          { memberId: "a", satang: 500_000 },
          { memberId: "b", satang: 200_000 },
        ],
        shares: [
          { memberId: "a", satang: 300_000 },
          { memberId: "b", satang: 300_000 },
          { memberId: "b", satang: 150 },
        ],
      }),
    );
    expect(balances.get("a")).toEqual({ ...NONE, paidInSatang: 1_500_000, sharesSatang: 300_000, balanceSatang: 1_200_000, hasShares: true, hasRecords: true });
    expect(balances.get("b")).toEqual({ ...NONE, paidInSatang: 200_000, sharesSatang: 300_150, balanceSatang: -100_150, hasShares: true, hasRecords: true });
  });

  it("gives a Member with nothing recorded a zero Balance and says so", () => {
    const balances = memberBalances(["a", "b"], poolOnly({ payments: [{ memberId: "a", satang: 100 }], shares: [] }));
    expect(balances.get("a")).toEqual({ ...NONE, paidInSatang: 100, sharesSatang: 0, balanceSatang: 100, hasShares: false, hasRecords: true });
    expect(balances.get("b")).toEqual({ ...NONE, paidInSatang: 0, sharesSatang: 0, balanceSatang: 0, hasShares: false, hasRecords: false });
  });

  it("counts a 0-satang share as a share (1 satang split across 3)", () => {
    const shares = splitEqually(1, ["a", "b", "c"]);
    const balances = memberBalances(["a", "b", "c"], poolOnly({ payments: [], shares }));
    expect(balances.get("c")).toEqual({ ...NONE, paidInSatang: 0, sharesSatang: 0, balanceSatang: 0, hasShares: true, hasRecords: true });
    expect(balances.get("a")!.balanceSatang).toBe(-1);
  });

  it("keeps a Member whose records remain but who is no longer listed, so nothing drops out of the sum", () => {
    const balances = memberBalances(["a"], poolOnly({ payments: [{ memberId: "gone", satang: 700 }], shares: [{ memberId: "gone", satang: 200 }] }));
    expect([...balances.keys()]).toEqual(["a", "gone"]);
    expect(balances.get("gone")!.balanceSatang).toBe(500);
  });

  it("refuses amounts that are not whole satang", () => {
    expect(() => memberBalances(["a"], poolOnly({ payments: [{ memberId: "a", satang: 1.5 }], shares: [] }))).toThrow(TypeError);
    expect(() => memberBalances(["a"], poolOnly({ payments: [], shares: [{ memberId: "a", satang: Number.NaN }] }))).toThrow(TypeError);
    const none = poolOnly({ payments: [], shares: [] });
    expect(() => memberBalances(["a"], { ...none, repayments: [{ memberId: "a", satang: 0.5 }] })).toThrow(TypeError);
    expect(() => memberBalances(["a"], { ...none, advances: [{ paidByMemberId: "a", satang: 2.5, status: "approved", shares: [] }] })).toThrow(TypeError);
    expect(() =>
      memberBalances(["a"], { ...none, sideExpenses: [{ paidByMemberId: "a", satang: 100, shares: [{ memberId: "a", satang: 0.1 }] }] }),
    ).toThrow(TypeError);
  });
});

describe("memberBalances with Advances, pay-backs and Side expenses", () => {
  const none = poolOnly({ payments: [], shares: [] });

  it("credits an approved Advance to its payer and charges its shares like a Pool expense", () => {
    // a paid ฿900 for a, b and c: a is owed ฿600, b and c owe ฿300 each.
    const balances = memberBalances(["a", "b", "c"], {
      ...none,
      advances: [{ paidByMemberId: "a", satang: 90_000, status: "approved", shares: splitEqually(90_000, ["a", "b", "c"]) }],
    });
    expect(balances.get("a")).toEqual({ ...NONE, paidInSatang: 0, advancesSatang: 90_000, sharesSatang: 30_000, balanceSatang: 60_000, hasShares: true, hasRecords: true });
    expect(balances.get("b")!.balanceSatang).toBe(-30_000);
    expect(balances.get("c")!.balanceSatang).toBe(-30_000);
  });

  it("counts a waiting or rejected Advance nowhere: not for its payer, not for its shares", () => {
    const shares = splitEqually(90_000, ["a", "b"]);
    const balances = memberBalances(["a", "b"], {
      ...none,
      advances: [
        { paidByMemberId: "a", satang: 90_000, status: "pending", shares },
        { paidByMemberId: "b", satang: 90_000, status: "rejected", shares },
      ],
    });
    for (const id of ["a", "b"]) {
      expect(balances.get(id)).toEqual({ ...NONE, paidInSatang: 0, sharesSatang: 0, balanceSatang: 0, hasShares: false, hasRecords: false });
    }
  });

  it("lowers the payer's Balance by what the Money holder paid back early, part or all", () => {
    const advance = { paidByMemberId: "a", satang: 50_000, status: "approved" as const, shares: splitEqually(50_000, ["b"]) };
    const part = memberBalances(["a", "b"], { ...none, advances: [advance], repayments: [{ memberId: "a", satang: 20_000 }] });
    expect(part.get("a")).toEqual({
      ...NONE,
      paidInSatang: 0,
      advancesSatang: 50_000,
      repaidSatang: 20_000,
      sharesSatang: 0,
      balanceSatang: 30_000,
      hasShares: true,
      hasRecords: true,
    });
    const full = memberBalances(["a", "b"], {
      ...none,
      advances: [advance],
      repayments: [
        { memberId: "a", satang: 20_000 },
        { memberId: "a", satang: 30_000 },
      ],
    });
    expect(full.get("a")!.balanceSatang).toBe(0);
    expect(full.get("b")!.balanceSatang).toBe(-50_000);
  });

  it("credits a Side expense's payer with what the others owe, and charges each other Member their share", () => {
    // a paid ฿100.01 for a, b and c: shares 3,334 / 3,334 / 3,333 satang.
    const balances = memberBalances(["a", "b", "c"], {
      ...none,
      sideExpenses: [{ paidByMemberId: "a", satang: 10_001, shares: splitEqually(10_001, ["a", "b", "c"]) }],
    });
    expect(balances.get("a")).toEqual({ ...NONE, paidInSatang: 0, sideExpensesPaidSatang: 6_667, sharesSatang: 0, balanceSatang: 6_667, hasShares: true, hasRecords: true });
    expect(balances.get("b")).toEqual({ ...NONE, paidInSatang: 0, sharesSatang: 3_334, balanceSatang: -3_334, hasShares: true, hasRecords: true });
    expect(balances.get("c")!.balanceSatang).toBe(-3_333);
  });

  it("credits the whole Side expense when its payer is not in the split", () => {
    const balances = memberBalances(["a", "b"], { ...none, sideExpenses: [{ paidByMemberId: "a", satang: 500, shares: [{ memberId: "b", satang: 500 }] }] });
    expect(balances.get("a")!.sideExpensesPaidSatang).toBe(500);
    expect(balances.get("a")!.balanceSatang).toBe(500);
    expect(balances.get("b")!.balanceSatang).toBe(-500);
  });

  it("adds everything up for one Member: paid in + Advances + Side expenses for others − shares − pay-backs", () => {
    const balances = memberBalances(["a", "b"], {
      payments: [{ memberId: "a", satang: 300_000 }],
      shares: [
        { memberId: "a", satang: 100_000 },
        { memberId: "b", satang: 100_000 },
      ],
      advances: [
        {
          paidByMemberId: "a",
          satang: 40_000,
          status: "approved",
          shares: [
            { memberId: "a", satang: 20_000 },
            { memberId: "b", satang: 20_000 },
          ],
        },
      ],
      repayments: [{ memberId: "a", satang: 10_000 }],
      sideExpenses: [
        {
          paidByMemberId: "a",
          satang: 6_000,
          shares: [
            { memberId: "a", satang: 3_000 },
            { memberId: "b", satang: 3_000 },
          ],
        },
        { paidByMemberId: "b", satang: 1_000, shares: [{ memberId: "a", satang: 1_000 }] },
      ],
    });
    // 300,000 + 40,000 + 3,000 − (100,000 + 20,000 + 1,000) − 10,000
    expect(balances.get("a")).toEqual({
      paidInSatang: 300_000,
      advancesSatang: 40_000,
      sideExpensesPaidSatang: 3_000,
      sidePaymentsSatang: 0,
      repaidSatang: 10_000,
      sharesSatang: 121_000,
      balanceSatang: 212_000,
      hasShares: true,
      hasRecords: true,
    });
  });
});

/** A small seeded PRNG (mulberry32), so every run checks the same trips and a failure can be replayed. */
function random(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  return { next, int };
}

/** Amounts people type, plus the awkward ones: 1 satang, odd satang, large sums. */
function amount(rng: ReturnType<typeof random>): number {
  const kind = rng.int(0, 4);
  if (kind === 0) return 1;
  if (kind === 1) return rng.int(1, 999);
  if (kind === 2) return rng.int(1, 100_000) * 100;
  if (kind === 3) return rng.int(1, 10_000_000_000);
  return rng.int(1, 5_000_000);
}

describe("Balances sum to zero against the Pool wallet (SUC-24)", () => {
  // The Pool wallet's position is what it holds (wallet − Shortfall = in − out). That money belongs to
  // the Members, so the Balances add up to exactly it: Balances plus the Pool's own position (−it) are 0.
  // Money out, as the Pool log counts it: Pool expenses and early pay-backs. An approved Advance is not
  // money out (its payer's own money paid for it), and a Side expense never touches the Pool wallet.
  it("holds for many random Trips: part-paid Collections, Advances of every status, pay-backs, Side expenses, Left members", () => {
    const statuses = ["pending", "approved", "rejected"] as const;
    for (let seed = 1; seed <= 500; seed += 1) {
      const rng = random(seed);
      const members = Array.from({ length: rng.int(1, 15) }, (_, i) => `m${i}`);
      const pick = () => members[rng.int(0, members.length - 1)]!;
      // A subset in Trip order, at least one Member.
      const subset = () => {
        const chosen = members.filter(() => rng.next() < 0.7);
        return chosen.length > 0 ? chosen : [members[0]!];
      };
      // Payments of any size: a Collection paid in full, in part, or not at all.
      const payments = Array.from({ length: rng.int(0, 30) }, () => ({ memberId: pick(), satang: amount(rng) }));
      const expenses = Array.from({ length: rng.int(0, 25) }, () => ({ satang: amount(rng), chargedTo: subset() }));
      const shares = expenses.flatMap((e) => splitEqually(e.satang, e.chargedTo));
      const advances = Array.from({ length: rng.int(0, 10) }, () => {
        const satang = amount(rng);
        return { paidByMemberId: pick(), satang, status: statuses[rng.int(0, 2)]!, shares: splitEqually(satang, subset()) };
      });
      // Early pay-backs of approved Advances only, never more than each one: none, part, or all of it.
      const repayments = advances
        .filter((a) => a.status === "approved")
        .flatMap((a) => {
          const kind = rng.int(0, 2);
          if (kind === 0) return [];
          if (kind === 1) return [{ memberId: a.paidByMemberId, satang: rng.int(1, a.satang) }];
          const first = rng.int(0, a.satang);
          return [
            { memberId: a.paidByMemberId, satang: first },
            { memberId: a.paidByMemberId, satang: a.satang - first },
          ];
        });
      const sideExpenses = Array.from({ length: rng.int(0, 10) }, () => {
        const satang = amount(rng);
        return { paidByMemberId: pick(), satang, shares: splitEqually(satang, subset()) };
      });
      // A Left member stays listed; a Member no longer listed at all still has their records counted.
      const listed = members.length > 1 && rng.next() < 0.3 ? members.slice(1) : members;

      const inSatang = payments.reduce((sum, p) => sum + p.satang, 0);
      const outSatang = expenses.reduce((sum, e) => sum + e.satang, 0) + repayments.reduce((sum, r) => sum + r.satang, 0);
      const { walletSatang, shortfallSatang } = poolWalletFigures({ inSatang, outSatang });
      const balances = memberBalances(listed, { payments, shares, advances, repayments, sideExpenses });
      const total = [...balances.values()].reduce((sum, b) => sum + b.balanceSatang, 0);

      expect(total - (walletSatang - shortfallSatang), `seed ${seed}`).toBe(0);
    }
  });
});
