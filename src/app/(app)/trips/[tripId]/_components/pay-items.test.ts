import { describe, expect, it } from "vitest";
import type { SettlementParty, SettlementTransfer } from "../settlement/_components/types";
import { collection } from "./home-fixtures";
import { backFromPay, fromPayHref, isFromPay, payItems, payPath, type PayItemsInput } from "./pay-items";

const me: SettlementParty = { kind: "member", memberId: "m2", displayName: "นุ่น", isMe: true };
const other = (id: string, displayName: string): SettlementParty => ({ kind: "member", memberId: id, displayName, isMe: false });
const pool: SettlementParty = { kind: "pool", holderName: "แพร", holderIsMe: false };

function transfer(id: string, from: SettlementParty, to: SettlementParty, satang: number, status: SettlementTransfer["status"] = "todo"): SettlementTransfer {
  return { transferId: id, from, to, satang, status, receiverHasPromptPay: true, href: `/trips/t1/settlement?transfer=${id}` };
}

const bill = (satang: number, paymentId: string | null = null) => ({ satang, paymentId });
const group = (memberId: string, displayName: string, bills: ReturnType<typeof bill>[]) => ({ payee: { memberId, displayName }, bills });

function input(extra: Partial<PayItemsInput> = {}): PayItemsInput {
  return { tripId: "t1", phase: "pre-trip", collections: [], sidePayments: null, transfers: [], ...extra };
}

const OWED = { owedSatang: 1_000_000, remainingSatang: 1_000_000 };

describe("payItems: the Collection row", () => {
  it("is the first Collection due now that the viewer can act on, for what is left of it", () => {
    const items = payItems(input({ collections: [collection(1, { status: "partial", ...OWED, paidSatang: 400_000, remainingSatang: 600_000 }), collection(2)] }));
    expect(items.rows).toHaveLength(1);
    expect(items.rows[0]).toMatchObject({ kind: "collection", id: "c1", satang: 600_000, state: "partial", waiting: false, href: "/trips/t1/collections/c1/pay" });
    expect(items.totalSatang).toBe(600_000);
  });

  it("skips a Collection that is paid, exempt or waiting for the first one still to pay", () => {
    const items = payItems(input({ collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }), collection(2, { status: "exempt", remainingSatang: 0 }, { isEarly: false }), collection(3, {}, { isEarly: false })] }));
    expect(items.rows.map((r) => r.id)).toEqual(["c3"]);
  });

  it("sends a rejected Slip to resend, and keeps the row payable", () => {
    const items = payItems(input({ collections: [collection(1, { rejection: { byName: "แพร", reason: "ยอดไม่ตรง" } })] }));
    expect(items.rows[0]).toMatchObject({ state: "rejected", waiting: false, href: "/trips/t1/collections/c1/slip" });
    expect(items.totalSatang).toBe(1_000_000);
  });

  it("falls back to the pay screen when a rejected Collection has no Slip link", () => {
    const c = collection(1, { rejection: { byName: "แพร", reason: "x" } }, { slipHref: undefined });
    expect(payItems(input({ collections: [c] })).rows[0]!.href).toBe("/trips/t1/collections/c1/pay");
  });

  it("is a waiting row for a Slip the Money holder has not checked: no link, not in the total", () => {
    const items = payItems(input({ collections: [collection(1, { status: "waiting", slipSentOn: "2027-01-02" })] }));
    expect(items.rows[0]).toMatchObject({ kind: "collection", state: "waiting", waiting: true, href: null });
    expect(items.totalSatang).toBe(0);
    expect(items.target).toBeNull();
  });
});

describe("payItems: Side payments owed", () => {
  const side = (groups: ReturnType<typeof group>[], canPay = true) => ({ groups, canPay });

  it("is one row per person, with how many bills and what they add up to, linking to the choose screen", () => {
    const items = payItems(input({ sidePayments: side([group("m3", "บอม", [bill(30_000), bill(20_000)]), group("m4", "ต้น", [bill(5_000)])]) }));
    expect(items.rows).toMatchObject([
      { kind: "side", id: "m3", payee: { displayName: "บอม" }, count: 2, satang: 50_000, href: "/trips/t1/side-payments?payee=m3" },
      { kind: "side", id: "m4", payee: { displayName: "ต้น" }, count: 1, satang: 5_000, href: "/trips/t1/side-payments?payee=m4" },
    ]);
    expect(items.totalSatang).toBe(55_000);
  });

  it("leaves out bills already in a Side payment on its way, and a person with none left", () => {
    const items = payItems(input({ sidePayments: side([group("m3", "บอม", [bill(30_000), bill(20_000, "p1")]), group("m4", "ต้น", [bill(5_000, "p2")])]) }));
    expect(items.rows).toMatchObject([{ id: "m3", count: 1, satang: 30_000 }]);
  });

  it("shows nothing when the viewer cannot pay now (Left member, Settlement started)", () => {
    expect(payItems(input({ sidePayments: side([group("m3", "บอม", [bill(30_000)])], false) })).rows).toEqual([]);
  });

  it("shows nothing outside the Pre-trip and Trip phases", () => {
    expect(payItems(input({ phase: "settling", sidePayments: side([group("m3", "บอม", [bill(30_000)])]) })).rows).toEqual([]);
    expect(payItems(input({ phase: "closed", sidePayments: side([group("m3", "บอม", [bill(30_000)])]) })).rows).toEqual([]);
  });
});

describe("payItems: order, total and the primary target", () => {
  const mixed = () =>
    input({
      phase: "trip",
      collections: [collection(1), collection(2, { status: "waiting" }, { isEarly: false })],
      sidePayments: { canPay: true, groups: [group("m3", "บอม", [bill(30_000)])] },
    });

  it("lists the Collection, then Side payments, then waiting rows", () => {
    const items = payItems(mixed());
    expect(items.rows.map((r) => r.id)).toEqual(["c1", "m3", "c2"]);
  });

  it("totals only the rows still to pay", () => {
    expect(payItems(mixed()).totalSatang).toBe(1_030_000);
  });

  it("with one row to pay opens that item's own screen", () => {
    const one = payItems(input({ sidePayments: { canPay: true, groups: [group("m3", "บอม", [bill(30_000)])] } }));
    expect(one.target).toBe("/trips/t1/side-payments?payee=m3");
    expect(payItems(input({ collections: [collection(1)] })).target).toBe("/trips/t1/collections/c1/pay");
  });

  it("a waiting row beside one row to pay still counts as one", () => {
    const items = payItems(input({ collections: [collection(1, { status: "waiting" }, { isEarly: false })], sidePayments: { canPay: true, groups: [group("m3", "บอม", [bill(30_000)])] } }));
    expect(items.target).toBe("/trips/t1/side-payments?payee=m3");
  });

  it("with two or more rows to pay opens the pay screen", () => {
    expect(payItems(mixed()).target).toBe(payPath("t1"));
    expect(payPath("t 1")).toBe("/trips/t%201/pay");
  });

  it("the primary is the first row to pay", () => {
    expect(payItems(mixed()).primary?.id).toBe("c1");
  });

  it("is empty, with no target and no primary, when nothing is owed", () => {
    const items = payItems(input({ collections: [collection(1, { status: "paid", remainingSatang: 0 })] }));
    expect(items).toMatchObject({ rows: [], totalSatang: 0, target: null, primary: null });
    expect(items.later).toEqual({ rows: [], satang: 0 });
  });
});

describe("payItems: later Collections", () => {
  it("adds up what the viewer can still pay early, and rows each to pay at today's pay route", () => {
    const items = payItems(input({ collections: [collection(1), collection(2, { owedSatang: 500_000, remainingSatang: 500_000 }), collection(3, { status: "paid", remainingSatang: 0 })] }));
    expect(items.later.rows).toMatchObject([{ id: "c2", satang: 500_000, href: "/trips/t1/collections/c2/pay" }]);
    expect(items.later.satang).toBe(500_000);
    expect(items.totalSatang).toBe(1_000_000);
  });

  it("is not part of the rows, the total or the primary target", () => {
    const items = payItems(input({ collections: [collection(1), collection(2)] }));
    expect(items.rows.map((r) => r.id)).toEqual(["c1"]);
    expect(items.target).toBe("/trips/t1/collections/c1/pay");
  });

  it("is every actionable Collection when none is due now", () => {
    const items = payItems(input({ collections: [collection(1, { status: "waiting" }, { isEarly: false }), collection(2), collection(3)] }));
    expect(items.later.rows.map((r) => r.id)).toEqual(["c2", "c3"]);
    expect(items.later.satang).toBe(2_000_000);
  });

  it("is none in the Settling phase", () => {
    expect(payItems(input({ phase: "settling", collections: [collection(1), collection(2)] })).later.rows).toEqual([]);
  });
});

describe("payItems: Settling transfers", () => {
  const transfers = [
    transfer("x1", me, other("m3", "บอม"), 120_000),
    transfer("x2", me, pool, 80_000, "sent"),
    transfer("x3", me, other("m4", "ต้น"), 10_000, "received"),
    transfer("x4", other("m5", "แพร"), me, 70_000),
    transfer("x5", other("m4", "ต้น"), other("m3", "บอม"), 99_000),
  ];

  it("is the viewer's own transfers still open: to pay first, sent ones as waiting rows", () => {
    const items = payItems(input({ phase: "settling", transfers }));
    expect(items.rows).toMatchObject([
      { kind: "transfer", id: "x1", satang: 120_000, waiting: false, href: "/trips/t1/settlement?transfer=x1" },
      { kind: "transfer", id: "x2", satang: 80_000, waiting: true },
    ]);
    expect(items.totalSatang).toBe(120_000);
  });

  it("counts the Pool wallet's transfers when the viewer is its Money holder", () => {
    const poolMine: SettlementParty = { kind: "pool", holderName: "นุ่น", holderIsMe: true };
    const items = payItems(input({ phase: "settling", transfers: [transfer("x6", poolMine, other("m3", "บอม"), 50_000)] }));
    expect(items.rows.map((r) => r.id)).toEqual(["x6"]);
  });

  it("with one open transfer opens its card, with several the pay screen", () => {
    expect(payItems(input({ phase: "settling", transfers })).target).toBe("/trips/t1/settlement?transfer=x1");
    const two = [...transfers, transfer("x7", me, other("m6", "กาย"), 5_000)];
    expect(payItems(input({ phase: "settling", transfers: two })).target).toBe(payPath("t1"));
  });

  it("ignores Collections and Side payments", () => {
    const items = payItems(input({ phase: "settling", collections: [collection(1)], sidePayments: { canPay: true, groups: [group("m3", "บอม", [bill(30_000)])] }, transfers: [] }));
    expect(items.rows).toEqual([]);
  });

  it("is empty once everything is received", () => {
    expect(payItems(input({ phase: "settling", transfers: [transfer("x3", me, other("m4", "ต้น"), 10_000, "received")] })).rows).toEqual([]);
  });
});

describe("payItems: a Left member and a changing Money holder", () => {
  it("a Left member keeps the rows and the total but gets no button, no target and no early payments", () => {
    const items = payItems(input({ viewOnly: true, collections: [collection(1), collection(2)] }));
    expect(items.viewOnly).toBe(true);
    expect(items.rows.map((r) => r.id)).toEqual(["c1"]);
    expect(items.totalSatang).toBe(1_000_000);
    expect(items).toMatchObject({ primary: null, target: null });
    expect(items.later.rows).toEqual([]);
  });

  it("a Left member in the Settling phase sees their transfers with no button", () => {
    const items = payItems(input({ viewOnly: true, phase: "settling", transfers: [transfer("x1", me, other("m3", "บอม"), 120_000)] }));
    expect(items.rows).toHaveLength(1);
    expect(items.target).toBeNull();
  });

  it("while the Money holder is changing, no Collection row (or early payment) stands, and the Side payments stay", () => {
    const items = payItems(
      input({ holderChanging: true, collections: [collection(1), collection(2)], sidePayments: { canPay: true, groups: [group("m3", "บอม", [bill(30_000)])] } }),
    );
    expect(items.holderChanging).toBe(true);
    expect(items.rows.map((r) => r.id)).toEqual(["m3"]);
    expect(items.later.rows).toEqual([]);
    expect(items.target).toBe("/trips/t1/side-payments?payee=m3");
  });

  it("is not changing by default", () => {
    expect(payItems(input()).holderChanging).toBe(false);
  });
});

describe("the ?from=pay link", () => {
  it("only the literal 'pay' counts", () => {
    expect(isFromPay("pay")).toBe(true);
    for (const v of ["Pay", "pay ", "//evil.example", "https://evil.example", "", undefined, ["pay"], ["pay", "x"], null]) expect(isFromPay(v)).toBe(false);
  });

  it("adds from=pay to a link, after any query it already has", () => {
    expect(fromPayHref("/trips/t1/side-payments?payee=m3")).toBe("/trips/t1/side-payments?payee=m3&from=pay");
    expect(fromPayHref("/trips/t1/side-payments")).toBe("/trips/t1/side-payments?from=pay");
    expect(fromPayHref("/trips/t1/settlement?transfer=x1")).toBe("/trips/t1/settlement?transfer=x1&from=pay");
  });

  it("goes back to the pay screen from there, and to the screen's own back link from anywhere else", () => {
    expect(backFromPay("pay", "t1", "/trips/t1")).toBe("/trips/t1/pay");
    expect(backFromPay("https://evil.example", "t1", "/trips/t1")).toBe("/trips/t1");
    expect(backFromPay(undefined, "t1", "/trips/t1")).toBe("/trips/t1");
  });
});
