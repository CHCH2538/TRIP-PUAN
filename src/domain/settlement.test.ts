import { describe, expect, it } from "vitest";
import { memberBalances, type BalanceRecords } from "./balance";
import { poolWalletFigures } from "./pool-wallet";
import { onBehalfConfirmers, settlementTransfers, type SettlementTransfer } from "./settlement";
import { splitEqually } from "./split";

const none: BalanceRecords = { payments: [], shares: [], advances: [], repayments: [], sideExpenses: [] };

/** Balances as a Map, the shape memberBalances gives. */
const balancesOf = (entries: Record<string, number>) => new Map(Object.entries(entries).map(([memberId, balanceSatang]) => [memberId, { balanceSatang }]));
const wallet = (walletSatang: number) => ({ walletSatang, shortfallSatang: 0 });
const shortfall = (shortfallSatang: number) => ({ walletSatang: 0, shortfallSatang });

describe("settlementTransfers", () => {
  it("settles the ticket's example: Beam pays Fern ฿200, and the Money holder pays Fern ฿300", () => {
    // ฿3,000 in (Beam ฿1,000, Fern and Holder ฿700 each); ฿2,100 of Pool expenses, ฿700 each. The
    // Pool wallet keeps ฿300, all of it Beam's. Fern paid a ฿500 massage for Beam (a Side expense).
    const records: BalanceRecords = {
      ...none,
      payments: [
        { memberId: "beam", satang: 100_000 },
        { memberId: "fern", satang: 70_000 },
        { memberId: "holder", satang: 70_000 },
      ],
      shares: [
        { memberId: "beam", satang: 70_000 },
        { memberId: "fern", satang: 70_000 },
        { memberId: "holder", satang: 70_000 },
      ],
      sideExpenses: [{ paidByMemberId: "fern", satang: 50_000, shares: [{ memberId: "beam", satang: 50_000 }] }],
    };
    const balances = memberBalances(["beam", "fern", "holder"], records);
    const pool = poolWalletFigures({ inSatang: 240_000, outSatang: 210_000 });
    expect(pool).toEqual({ walletSatang: 30_000, shortfallSatang: 0 });

    expect(settlementTransfers({ balances, pool, moneyHolderMemberId: "holder", completed: [] })).toEqual([
      { fromMemberId: "holder", toMemberId: "fern", satang: 30_000 },
      { fromMemberId: "beam", toMemberId: "fern", satang: 20_000 },
    ]);
  });

  it("pays the Money holder back a Shortfall they covered from their own money", () => {
    // ฿600 in, ฿200 from each of three; ฿900 of Pool expenses, ฿300 each. The Money holder covered the
    // ฿300 Shortfall, ฿100 of it their own share: the other two owe them ฿100 each.
    const balances = balancesOf({ holder: -10_000, a: -10_000, b: -10_000 });
    expect(settlementTransfers({ balances, pool: shortfall(30_000), moneyHolderMemberId: "holder", completed: [] })).toEqual([
      { fromMemberId: "a", toMemberId: "holder", satang: 10_000 },
      { fromMemberId: "b", toMemberId: "holder", satang: 10_000 },
    ]);
  });

  it("has the Money holder pay out what is left in the Pool wallet, and nothing more", () => {
    // ฿400 in from each of three; ฿600 of Pool expenses, ฿200 each. ฿600 is left, ฿200 of it the holder's own.
    const balances = balancesOf({ holder: 20_000, b: 20_000, c: 20_000 });
    expect(settlementTransfers({ balances, pool: wallet(60_000), moneyHolderMemberId: "holder", completed: [] })).toEqual([
      { fromMemberId: "holder", toMemberId: "b", satang: 20_000 },
      { fromMemberId: "holder", toMemberId: "c", satang: 20_000 },
    ]);
  });

  it("gives no transfers when everyone is square", () => {
    expect(settlementTransfers({ balances: balancesOf({ a: 0, b: 0 }), pool: wallet(0), moneyHolderMemberId: "a", completed: [] })).toEqual([]);
    // The only money left in the Pool wallet is the Money holder's own.
    expect(settlementTransfers({ balances: balancesOf({ a: 5_000, b: 0 }), pool: wallet(5_000), moneyHolderMemberId: "a", completed: [] })).toEqual([]);
    expect(settlementTransfers({ balances: new Map(), pool: wallet(0), moneyHolderMemberId: "a", completed: [] })).toEqual([]);
  });

  it("settles a Left member like anyone else", () => {
    // มิ้นท์ paid ฿500 in and left after ฿126 of shares: she is owed ฿374.
    const balances = balancesOf({ holder: 0, mint: 37_400, guy: -10_000 });
    expect(settlementTransfers({ balances, pool: wallet(27_400), moneyHolderMemberId: "holder", completed: [] })).toEqual([
      { fromMemberId: "holder", toMemberId: "mint", satang: 27_400 },
      { fromMemberId: "guy", toMemberId: "mint", satang: 10_000 },
    ]);
  });

  it("gives the same transfers whatever order the Balances come in, ties going to the smaller memberId", () => {
    const entries = { d: -5_000, b: 5_000, a: -5_000, c: 5_000 };
    const reversed = new Map([...balancesOf(entries)].reverse());
    const expected = [
      { fromMemberId: "a", toMemberId: "b", satang: 5_000 },
      { fromMemberId: "d", toMemberId: "c", satang: 5_000 },
    ];
    expect(settlementTransfers({ balances: balancesOf(entries), pool: wallet(0), moneyHolderMemberId: "a", completed: [] })).toEqual(expected);
    expect(settlementTransfers({ balances: reversed, pool: wallet(0), moneyHolderMemberId: "a", completed: [] })).toEqual(expected);
  });

  it("refuses Balances that do not add up to the Pool wallet, and amounts that are not whole satang", () => {
    expect(() => settlementTransfers({ balances: balancesOf({ a: 100, b: 0 }), pool: wallet(0), moneyHolderMemberId: "a", completed: [] })).toThrow(RangeError);
    expect(() => settlementTransfers({ balances: balancesOf({ a: 0.5, b: -0.5 }), pool: wallet(0), moneyHolderMemberId: "a", completed: [] })).toThrow(TypeError);
  });
});

describe("settlementTransfers after some transfers are done", () => {
  // The ticket's example: Beam −฿200, Fern +฿500, and the Money holder holds ฿300 of Beam's.
  const example = { beam: -20_000, fern: 50_000, holder: 0 };
  const run = (balances: Record<string, number>, completed: SettlementTransfer[]) =>
    settlementTransfers({ balances: balancesOf(balances), pool: wallet(30_000), moneyHolderMemberId: "holder", completed });

  it("keeps a completed transfer and leaves only the rest", () => {
    expect(run(example, [{ fromMemberId: "beam", toMemberId: "fern", satang: 20_000 }])).toEqual([{ fromMemberId: "holder", toMemberId: "fern", satang: 30_000 }]);
    expect(
      run(example, [
        { fromMemberId: "beam", toMemberId: "fern", satang: 20_000 },
        { fromMemberId: "holder", toMemberId: "fern", satang: 30_000 },
      ]),
    ).toEqual([]);
  });

  it("works the rest out again when a record changes, keeping what was done", () => {
    // The Money holder paid Fern ฿300. Then Beam records a ฿100 coffee he paid for Fern (a Side expense).
    expect(run({ beam: -10_000, fern: 40_000, holder: 0 }, [{ fromMemberId: "holder", toMemberId: "fern", satang: 30_000 }])).toEqual([
      { fromMemberId: "beam", toMemberId: "fern", satang: 10_000 },
    ]);
  });

  it("keeps a completed transfer that is now more than needed, and sends the difference back", () => {
    // Beam paid Fern ฿200. Then the massage is corrected from ฿500 to ฿100: Fern was only owed ฿100,
    // and Beam is owed his ฿300 from the Pool wallet less ฿100.
    expect(run({ beam: 20_000, fern: 10_000, holder: 0 }, [{ fromMemberId: "beam", toMemberId: "fern", satang: 20_000 }])).toEqual([
      { fromMemberId: "holder", toMemberId: "beam", satang: 30_000 },
      { fromMemberId: "fern", toMemberId: "beam", satang: 10_000 },
    ]);
  });

  it("refuses a completed transfer that is not a positive whole amount between two Members", () => {
    for (const bad of [
      { fromMemberId: "beam", toMemberId: "fern", satang: 0 },
      { fromMemberId: "beam", toMemberId: "fern", satang: -100 },
      { fromMemberId: "beam", toMemberId: "fern", satang: 0.5 },
      { fromMemberId: "beam", toMemberId: "beam", satang: 100 },
    ]) {
      expect(() => run(example, [bad]), JSON.stringify(bad)).toThrow();
    }
  });
});

/** A small seeded PRNG (mulberry32, as SUC-24's test), so every run checks the same Trips and a failure can be replayed. */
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

describe("settlementTransfers over many random Trips", () => {
  it("clears every position exactly, in positive whole amounts, nobody paying themself, in at most n − 1 transfers", () => {
    const statuses = ["pending", "approved", "rejected"] as const;
    for (let seed = 1; seed <= 500; seed += 1) {
      const rng = random(seed);
      const members = Array.from({ length: rng.int(1, 15) }, (_, i) => `m${i}`);
      const pick = () => members[rng.int(0, members.length - 1)]!;
      const subset = () => {
        const chosen = members.filter(() => rng.next() < 0.7);
        return chosen.length > 0 ? chosen : [members[0]!];
      };
      // The Trip, as in SUC-24's test: part-paid Collections, Pool expenses (a Shortfall or money left),
      // Advances of every status, early pay-backs, Side expenses, and Members no longer listed.
      const payments = Array.from({ length: rng.int(0, 30) }, () => ({ memberId: pick(), satang: amount(rng) }));
      const expenses = Array.from({ length: rng.int(0, 25) }, () => ({ satang: amount(rng), chargedTo: subset() }));
      const shares = expenses.flatMap((e) => splitEqually(e.satang, e.chargedTo));
      const advances = Array.from({ length: rng.int(0, 10) }, () => {
        const satang = amount(rng);
        return { paidByMemberId: pick(), satang, status: statuses[rng.int(0, 2)]!, shares: splitEqually(satang, subset()) };
      });
      const repayments = advances.filter((a) => a.status === "approved" && rng.next() < 0.5).map((a) => ({ memberId: a.paidByMemberId, satang: rng.int(1, a.satang) }));
      const sideExpenses = Array.from({ length: rng.int(0, 10) }, () => {
        const satang = amount(rng);
        return { paidByMemberId: pick(), satang, shares: splitEqually(satang, subset()) };
      });
      const listed = members.length > 1 && rng.next() < 0.3 ? members.slice(1) : members;
      const balances = memberBalances(listed, { payments, shares, advances, repayments, sideExpenses });
      const pool = poolWalletFigures({
        inSatang: payments.reduce((sum, p) => sum + p.satang, 0),
        outSatang: expenses.reduce((sum, e) => sum + e.satang, 0) + repayments.reduce((sum, r) => sum + r.satang, 0),
      });
      const moneyHolderMemberId = pick();
      // Transfers already marked received, of any size: some match what is owed, some overpay.
      const completed = Array.from({ length: rng.int(0, 4) }, () => ({ fromMemberId: pick(), toMemberId: pick(), satang: amount(rng) })).filter(
        (t) => t.fromMemberId !== t.toMemberId,
      );

      const transfers = settlementTransfers({ balances, pool, moneyHolderMemberId, completed });

      // Each position as the module doc states it: a Balance, and the Money holder's less what they hold.
      // Every Member of the Trip starts at 0 (one no longer listed, with no records, has no Balance).
      const position = new Map(members.map((memberId) => [memberId, balances.get(memberId)?.balanceSatang ?? 0]));
      const pay = ({ fromMemberId, toMemberId, satang }: SettlementTransfer) => {
        position.set(fromMemberId, position.get(fromMemberId)! + satang);
        position.set(toMemberId, position.get(toMemberId)! - satang);
      };
      position.set(moneyHolderMemberId, position.get(moneyHolderMemberId)! - (pool.walletSatang - pool.shortfallSatang));
      completed.forEach(pay);
      const toSettle = [...position.values()].filter((p) => p !== 0).length;
      for (const t of transfers) {
        expect(Number.isSafeInteger(t.satang) && t.satang > 0, `seed ${seed}: ${t.satang}`).toBe(true);
        expect(t.fromMemberId, `seed ${seed}`).not.toBe(t.toMemberId);
        pay(t);
      }
      expect([...position.values()].filter((p) => p !== 0), `seed ${seed}`).toEqual([]);
      expect(transfers.length, `seed ${seed}`).toBeLessThanOrEqual(Math.max(0, toSettle - 1));
      expect(transfers.length, `seed ${seed}`).toBeLessThanOrEqual(members.length - 1);
    }
  });
});

describe("onBehalfConfirmers: who confirms a transfer to a Name-only Member (SUC-82)", () => {
  const line = (memberId: string, left = false) => ({ memberId, hasAccount: true, left });
  const nameOnly = { memberId: "nong", hasAccount: false, left: false };
  const everyone = [line("ton"), line("prae"), line("guy"), nameOnly];

  it("is the Trip creator alone, when active and not the payer", () => {
    expect(onBehalfConfirmers({ members: everyone, creatorMemberId: "ton", payerMemberId: "prae" })).toEqual({ by: "creator", memberIds: ["ton"] });
  });

  it("is every other active Member with an account when the creator is the payer, or has left", () => {
    expect(onBehalfConfirmers({ members: everyone, creatorMemberId: "ton", payerMemberId: "ton" })).toEqual({ by: "member", memberIds: ["prae", "guy"] });
    const creatorLeft = [line("ton", true), line("prae"), line("guy"), nameOnly];
    expect(onBehalfConfirmers({ members: creatorLeft, creatorMemberId: "ton", payerMemberId: "prae" })).toEqual({ by: "member", memberIds: ["guy"] });
  });

  it("is the payer only when nobody else can: never a Left member or a Name-only Member", () => {
    expect(onBehalfConfirmers({ members: [line("ton"), line("guy", true), nameOnly], creatorMemberId: "ton", payerMemberId: "ton" })).toEqual({ by: "payer", memberIds: ["ton"] });
    expect(onBehalfConfirmers({ members: [line("ton", true), nameOnly], creatorMemberId: "ton", payerMemberId: "ton" })).toEqual({ by: "payer", memberIds: [] });
    const twoNameOnly = [line("ton", true), nameOnly, { memberId: "pa", hasAccount: false, left: false }];
    expect(onBehalfConfirmers({ members: twoNameOnly, creatorMemberId: "ton", payerMemberId: "pa" })).toEqual({ by: "payer", memberIds: [] });
  });
});

describe("a bill paid partly from the Pool wallet and partly by the Money holder's own money", () => {
  // The owner's case: the Pool wallet holds ฿2,000 (฿500 from each of four), and a ฿4,500 food bill is
  // paid ฿2,000 from it and ฿2,500 from the Money holder's own money. Everyone shares the bill equally.
  const ids = ["holder", "b", "c", "d"];
  const paidIn = ids.map((memberId) => ({ memberId, satang: 50_000 }));
  const sharesOf = (total: number) => splitEqually(total, ids);
  // Each of the other three owes the Money holder ฿625: the ฿2,500 they covered, less their own ฿625.
  const expected: SettlementTransfer[] = [
    { fromMemberId: "b", toMemberId: "holder", satang: 62_500 },
    { fromMemberId: "c", toMemberId: "holder", satang: 62_500 },
    { fromMemberId: "d", toMemberId: "holder", satang: 62_500 },
  ];

  it("recorded as one ฿4,500 Pool expense: the wallet goes to 0, a ฿2,500 Shortfall, paid back to the Money holder", () => {
    const balances = memberBalances(ids, { ...none, payments: paidIn, shares: sharesOf(450_000) });
    const pool = poolWalletFigures({ inSatang: 200_000, outSatang: 450_000 });
    expect(pool).toEqual({ walletSatang: 0, shortfallSatang: 250_000 });
    expect(balances.get("holder")?.balanceSatang).toBe(-62_500);
    expect(settlementTransfers({ balances, pool, moneyHolderMemberId: "holder", completed: [] })).toEqual(expected);
  });

  it("recorded as a ฿2,000 Pool expense and a ฿2,500 own-money cost: the same transfers, counted once", () => {
    const balances = memberBalances(ids, {
      ...none,
      payments: paidIn,
      shares: sharesOf(200_000),
      advances: [{ paidByMemberId: "holder", satang: 250_000, status: "approved", shares: sharesOf(250_000) }],
    });
    const pool = poolWalletFigures({ inSatang: 200_000, outSatang: 200_000 });
    expect(pool).toEqual({ walletSatang: 0, shortfallSatang: 0 });
    expect(balances.get("holder")?.balanceSatang).toBe(187_500);
    expect(settlementTransfers({ balances, pool, moneyHolderMemberId: "holder", completed: [] })).toEqual(expected);
  });
});
