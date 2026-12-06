// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BalanceView } from "@/server/data/balance";

class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
}));
const requireActor = vi.fn(async (returnTo: string) => ({ userId: "U1", name: returnTo }));
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const getBalanceFor = vi.fn<(ctx: unknown, tripId: string, memberId: string) => Promise<BalanceView | null>>(async () => null);
vi.mock("@/server/data/balance", () => ({
  getBalanceFor: (ctx: unknown, tripId: string, memberId: string) => getBalanceFor(ctx, tripId, memberId),
}));

const { default: BalancePage } = await import("./page");

const view: BalanceView = {
  member: { memberId: "m2", displayName: "Guy" },
  isViewer: false,
  balanceSatang: 74_998,
  totals: { paidInSatang: 100_000, advancesSatang: 0, sideExpensesPaidSatang: 0, repaidSatang: 0, sharesSatang: 25_002, sidePaymentsSatang: 0 },
  items: [
    {
      kind: "poolExpenseShare",
      itemId: "s1",
      at: "2027-01-03T05:00:00.000Z",
      satang: 25_002,
      expense: { expenseId: "x1", title: "ราเมน", satang: 100_008, shareCount: 4, categoryName: "อาหาร" },
    },
    {
      kind: "collectionPayment",
      itemId: "p1",
      at: "2027-01-02T03:00:00.000Z",
      satang: 100_000,
      collection: { collectionId: "c1", collectionNumber: 1, name: "เก็บเงินรอบที่ 1" },
    },
  ],
  phase: "pre-trip",
  archived: false,
  moneyHolderName: "แพร",
};

const props = () =>
  ({ params: Promise.resolve({ tripId: "t1", memberId: "m2" }), searchParams: Promise.resolve({}) }) as PageProps<"/trips/[tripId]/balance/[memberId]">;

afterEach(cleanup);

describe("Balance page (S16 breakdown)", () => {
  it("asks for sign-in back to the page, and is not found for anyone who isn't a Member or a memberId not of this Trip", async () => {
    await expect(BalancePage(props())).rejects.toBeInstanceOf(NotFound);
    expect(requireActor).toHaveBeenCalledWith("/trips/t1/balance/m2");
    expect(getBalanceFor).toHaveBeenLastCalledWith({}, "t1", "m2");
  });

  it("goes Back to the Members list when opened from it, else to the Trip home", async () => {
    getBalanceFor.mockResolvedValue(view);
    render(await BalancePage({ ...props(), searchParams: Promise.resolve({ from: "members" }) }));
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/trips/t1/members");
    cleanup();
    render(await BalancePage(props()));
    expect(screen.getByRole("link", { name: "ย้อนกลับ" }).getAttribute("href")).toBe("/trips/t1");
  });

  it("shows the Balance with each record linking to where it came from", async () => {
    getBalanceFor.mockResolvedValue(view);
    render(await BalancePage(props()));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Guy");
    expect(screen.getByRole("link", { name: /ราเมน/ }).getAttribute("href")).toBe("/trips/t1/expenses/x1?from=balance&member=m2");
    expect(screen.getByRole("link", { name: /จ่ายรอบที่\u00a01/ }).getAttribute("href")).toBe("/trips/t1/collections/c1");
  });

  it("links Advances, their shares and pay-backs to the Advance, and Side expenses to the Side expense", async () => {
    const at = "2027-01-03T06:00:00.000Z";
    getBalanceFor.mockResolvedValue({
      ...view,
      items: [
        { kind: "advance", itemId: "a1", at, satang: 60_000, advance: { expenseId: "a1", title: "แท็กซี่", shareCount: 5, categoryName: "เดินทาง" } },
        { kind: "advanceShare", itemId: "as1", at, satang: 4_500, advance: { expenseId: "a2", title: "รถไฟ", satang: 9_000, shareCount: 2, paidByName: "ต้น" } },
        { kind: "payback", itemId: "r1", at, satang: 20_000, advance: { expenseId: "a1", title: "แท็กซี่" } },
        { kind: "sideExpensePaid", itemId: "se1", at, satang: 5_000, sideExpense: { sideExpenseId: "se1", title: "กาแฟ", satang: 10_000, shareCount: 2 } },
        {
          kind: "sideExpenseShare",
          itemId: "ss1",
          at,
          satang: 600,
          sideExpense: { sideExpenseId: "se2", title: "ขนมปัง", satang: 3_001, shareCount: 5, paidByName: "แพร" },
        },
      ],
    });
    render(await BalancePage(props()));
    const hrefOf = (name: RegExp) => screen.getByRole("link", { name }).getAttribute("href");
    expect(hrefOf(/รถไฟ/)).toBe("/trips/t1/advances/a2");
    expect(hrefOf(/คืนเงินสำรองจ่าย/)).toBe("/trips/t1/advances/a1");
    expect(screen.getAllByRole("link", { name: /แท็กซี่/ }).map((a) => a.getAttribute("href"))).toEqual(["/trips/t1/advances/a1", "/trips/t1/advances/a1"]);
    expect(hrefOf(/กาแฟ/)).toBe("/trips/t1/side-expenses/se1");
    expect(hrefOf(/ขนมปัง/)).toBe("/trips/t1/side-expenses/se2");
  });

  it("lists a payment with no Collection as โอนเข้ากองกลาง, linking its Slip only when the viewer may see it", async () => {
    const chat = { kind: "poolPayment", itemId: "p9", at: "2027-01-04T03:00:00.000Z", satang: 50_000, receivedDate: "2027-01-04", via: "slip" } as const;
    getBalanceFor.mockResolvedValue({ ...view, items: [{ ...chat, slipId: "sl1" }] });
    render(await BalancePage(props()));
    const row = screen.getByRole("link", { name: /โอนเข้ากองกลาง/ });
    expect(row.getAttribute("href")).toBe("/api/trips/t1/slips/sl1/image");
    expect(row.textContent).toContain("ส่งสลิปในแชท · ");
    expect(row.textContent).toContain("+฿500");
    cleanup();

    getBalanceFor.mockResolvedValue({ ...view, items: [{ ...chat, slipId: null }] });
    render(await BalancePage(props()));
    expect(screen.getByText("โอนเข้ากองกลาง")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /โอนเข้ากองกลาง/ })).toBeNull();
  });
});
