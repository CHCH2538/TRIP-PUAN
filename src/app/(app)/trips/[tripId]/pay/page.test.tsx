// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatDate } from "@/domain/dates";
import type { Satang } from "@/domain/money";
import type { SettlementView, TryAgain } from "@/server/data/settlement";
import type { SidePaymentChoices } from "@/server/data/side-payment-views";
import type { SlipPageView } from "@/server/data/slips";
import type { TripHomeView } from "@/server/data/trip-home";
import { format, getStrings } from "@/strings";
import { collection } from "../_components/home-fixtures";
import type { HomePhase } from "../_components/types";

class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  redirect: vi.fn(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
// SUC-99: the request's catalogue joins glossary terms with U+2060; match the plain text, as the other Thai tests do.
vi.mock("@/strings/keep-together", async (original) => ({ ...(await original<typeof import("@/strings/keep-together")>()), keepCatalogueTogether: <T,>(catalogue: T) => catalogue }));
const requireActor = vi.fn(async (..._args: unknown[]) => ({ userId: "U1", name: "นุ่น" }));
vi.mock("@/server/auth/session", () => ({ requireActor: (...args: unknown[]) => requireActor(...args) }));
vi.mock("@/server/data", () => ({ getReadContext: async () => ({}) }));
const getTripHomeFor = vi.fn(async (): Promise<TripHomeView | null> => null);
vi.mock("@/server/data/trip-home", () => ({ getTripHomeFor: () => getTripHomeFor() }));
const getSidePaymentChoicesFor = vi.fn(async (): Promise<SidePaymentChoices | null> => null);
vi.mock("@/server/data/side-payment-views", () => ({ getSidePaymentChoicesFor: () => getSidePaymentChoicesFor() }));
const myRejectionsFor = vi.fn(async () => new Map<string, { byName: string; reason: string }>());
const getSlipPageFor = vi.fn(async (_ctx: unknown, _tripId: string, _collectionId: string): Promise<Pick<SlipPageView, "isHolderChanging"> | null> => ({ isHolderChanging: false }));
vi.mock("@/server/data/slips", () => ({ myRejectionsFor: () => myRejectionsFor(), getSlipPageFor: (ctx: unknown, tripId: string, collectionId: string) => getSlipPageFor(ctx, tripId, collectionId) }));
const getSettlementFor = vi.fn(async (): Promise<SettlementView | TryAgain | null> => null);
vi.mock("@/server/data/settlement", () => ({
  getSettlementFor: () => getSettlementFor(),
  isTryAgain: (state: object | null) => state !== null && "tryAgain" in state,
}));

const { default: PayScreen } = await import("./page");
const th = getStrings();
const t = th.payScreen;

const props = { params: Promise.resolve({ tripId: "t1" }) } as PageProps<"/trips/[tripId]/pay">;
const home = (extra: { phase?: HomePhase; isLeft?: boolean; collections?: ReturnType<typeof collection>[] } = {}) =>
  ({
    phaseInfo: { phase: extra.phase ?? "pre-trip", daysToStart: 10 },
    viewer: { memberId: "m2", displayName: "นุ่น", isCreator: false, isMoneyHolder: false, canCreateCollection: false, isLeft: extra.isLeft ?? false },
    moneyHolderName: "แพร",
    noTripAccount: null,
    collections: extra.collections ?? [collection(1), collection(2, { owedSatang: 500_000, remainingSatang: 500_000 })],
  }) as unknown as TripHomeView;
const owed = (...payees: [string, string, number][]): SidePaymentChoices => ({
  groups: payees.map(([memberId, displayName, satang]) => ({
    payee: { memberId, displayName },
    alsoOwesMeSatang: 0,
    bills: [{ sideExpenseId: `s-${memberId}`, title: "แท็กซี่", spentOn: "2027-01-02", shareCount: 3, satang: satang as Satang, paymentId: null }],
  })),
  awaitingMe: [],
  canPay: true,
  settlementStarted: false,
  unpaidCount: payees.length,
  unpaidSatang: payees.reduce((n, p) => n + p[2], 0) as Satang,
});
const party = (memberId: string, displayName: string, isMe = false) => ({ kind: "member" as const, memberId, displayName, isMe });
const settling = (transfers: object[]): SettlementView => ({ started: true, version: "v1", transfers, recalculatedOn: null, starterNames: ["ต้น"] }) as unknown as SettlementView;
const hrefs = () => [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));

beforeEach(() => {
  getTripHomeFor.mockResolvedValue(home());
  getSidePaymentChoicesFor.mockResolvedValue(null);
  myRejectionsFor.mockResolvedValue(new Map());
  getSlipPageFor.mockResolvedValue({ isHolderChanging: false });
  getSettlementFor.mockResolvedValue(null);
});
afterEach(cleanup);

describe("Pay screen (SUC-102 จ่ายให้ใคร)", () => {
  it("is for the Trip's Members: anyone else gets not found, and the sign-in comes back here", async () => {
    getTripHomeFor.mockResolvedValueOnce(null);
    await expect(PayScreen(props)).rejects.toBeInstanceOf(NotFound);
    expect(requireActor).toHaveBeenCalledWith("/trips/t1/pay");
  });

  it("shows the title, the body and a back link to the Trip home", async () => {
    render(await PayScreen(props));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.title);
    expect(screen.getByText(t.body)).toBeTruthy();
    expect(hrefs()[0]).toBe("/trips/t1");
  });

  it("lists the same rows as the box, in order, each opening its flow from here (?from=pay)", async () => {
    getSidePaymentChoicesFor.mockResolvedValue(owed(["m3", "บอม", 30_000], ["m4", "ต้น", 5_000]));
    render(await PayScreen(props));
    const rows = screen.getAllByRole("listitem");
    // The Collection's own name, and its due date on one line (no break inside "15 ม.ค. 2027").
    expect(rows[0]!.textContent).toContain("เก็บเงินรอบที่ 1");
    expect(rows[0]!.textContent).toContain(format(t.row.collectionSub, { holder: "แพร", date: formatDate("2027-01-15", "th").replace(/ /g, "\u00a0") }));
    expect(rows[0]!.textContent).toContain("฿10,000");
    expect(rows[1]!.textContent).toContain(format(t.row.sideTitle, { name: "บอม" }));
    expect(rows[1]!.textContent).toContain(format(t.row.sideSub, { n: 1, name: "บอม" }));
    expect(rows[2]!.textContent).toContain(format(t.row.sideTitle, { name: "ต้น" }));
    expect(within(rows[0]!).getByRole("link").getAttribute("href")).toBe("/trips/t1/collections/c1/pay?from=pay");
    expect(within(rows[1]!).getByRole("link").getAttribute("href")).toBe("/trips/t1/side-payments?payee=m3&from=pay");
  });

  it("the primary pays the first row, by name and amount, with the come-back line under it", async () => {
    getSidePaymentChoicesFor.mockResolvedValue(owed(["m3", "บอม", 30_000]));
    render(await PayScreen(props));
    const primary = screen.getByRole("link", { name: format(t.pay, { name: "แพร", amount: "฿10,000" }) });
    expect(primary.getAttribute("href")).toBe("/trips/t1/collections/c1/pay?from=pay");
    expect(screen.getByText(t.comeBack)).toBeTruthy();
  });

  it("the primary can be a Side payment, which goes to the choose screen", async () => {
    getTripHomeFor.mockResolvedValue(home({ collections: [] }));
    getSidePaymentChoicesFor.mockResolvedValue(owed(["m3", "บอม", 30_000]));
    render(await PayScreen(props));
    expect(screen.getByRole("link", { name: format(t.pay, { name: "บอม", amount: "฿300" }) }).getAttribute("href")).toBe("/trips/t1/side-payments?payee=m3&from=pay");
  });

  it("pay early: later Collections as rows, each with a round 'จ่าย' button to today's pay route", async () => {
    render(await PayScreen(props));
    const section = screen.getByRole("heading", { name: t.early }).closest("section")!;
    expect(within(section).getByText(/รอบที่\s2/)).toBeTruthy();
    expect(within(section).getByRole("link", { name: format(th.tripHome.collections.pay, { amount: "฿5,000" }) }).getAttribute("href")).toBe("/trips/t1/collections/c2/pay?from=pay");
    // Not in the main list: one row there, so one list item before the section.
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("a rejected Slip keeps its pill and the primary resends it", async () => {
    myRejectionsFor.mockResolvedValue(new Map([["c1", { byName: "แพร", reason: "ยอดไม่ตรง" }]]));
    render(await PayScreen(props));
    expect(screen.getByText(th.tripHome.collections.pill.rejected)).toBeTruthy();
    expect(hrefs()).toContain("/trips/t1/collections/c1/slip?new=1&from=pay");
    // The primary says what it does: it opens the Slip upload, not a payment.
    expect(screen.getByRole("link", { name: th.tripHome.collections.resend }).getAttribute("href")).toBe("/trips/t1/collections/c1/slip?new=1&from=pay");
    expect(screen.queryByRole("link", { name: format(t.pay, { name: "แพร", amount: "฿10,000" }) })).toBeNull();
  });

  it("a renamed Collection keeps its own name in the row", async () => {
    getTripHomeFor.mockResolvedValue(home({ collections: [collection(1, {}, { name: "ค่าที่พัก" })] }));
    render(await PayScreen(props));
    expect(screen.getAllByRole("listitem")[0]!.textContent).toContain("ค่าที่พัก");
  });

  it("a Slip waiting for the Money holder is a waiting row: no link, and no primary for it", async () => {
    getTripHomeFor.mockResolvedValue(home({ collections: [collection(1, { status: "waiting" })] }));
    render(await PayScreen(props));
    expect(screen.getByText(th.tripHome.collections.pill.waiting)).toBeTruthy();
    expect(screen.queryByText(t.comeBack)).toBeNull();
    expect(hrefs().filter((h) => h !== "/trips/t1")).toEqual([]);
  });

  it("while the Money holder is changing: the notice in the Collection's place, Side payments stay", async () => {
    getSlipPageFor.mockResolvedValue({ isHolderChanging: true });
    getSidePaymentChoicesFor.mockResolvedValue(owed(["m3", "บอม", 30_000]));
    render(await PayScreen(props));
    expect(screen.getByText(th.pay.holderChangingTitle)).toBeTruthy();
    expect(screen.queryByText(format(th.pay.collection, { number: 1 }))).toBeNull();
    expect(screen.getByRole("link", { name: format(t.pay, { name: "บอม", amount: "฿300" }) })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: t.early })).toBeNull();
  });

  it("a Left member sees what they owe, told to pay the Money holder directly, with no button", async () => {
    getTripHomeFor.mockResolvedValue(home({ isLeft: true }));
    render(await PayScreen(props));
    expect(screen.getByText(format(th.leftMember.payNote, { name: "แพร" }))).toBeTruthy();
    expect(screen.queryByRole("link", { name: /^จ่ายให้/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: t.early })).toBeNull();
    expect(hrefs()).toEqual(["/trips/t1"]);
  });

  it("when everything is paid meanwhile: the result state and a way back to the Trip", async () => {
    getTripHomeFor.mockResolvedValue(home({ collections: [collection(1, { status: "paid", remainingSatang: 0 })] }));
    render(await PayScreen(props));
    expect(screen.getByRole("heading", { name: t.empty.title })).toBeTruthy();
    expect(screen.getByText(t.empty.body)).toBeTruthy();
    expect(screen.getByRole("link", { name: t.empty.back }).getAttribute("href")).toBe("/trips/t1");
    expect(screen.queryByText(t.comeBack)).toBeNull();
  });

  it("a Closed Trip has nothing to pay", async () => {
    getTripHomeFor.mockResolvedValue(home({ phase: "closed" }));
    getSidePaymentChoicesFor.mockResolvedValue(owed(["m3", "บอม", 30_000]));
    render(await PayScreen(props));
    expect(screen.getByRole("heading", { name: t.empty.title })).toBeTruthy();
  });
});

describe("Pay screen in the Settling phase", () => {
  const mine = (transferId: string, to: ReturnType<typeof party>, satang: number, status = "todo") => ({
    transferId,
    from: party("m2", "นุ่น", true),
    to,
    satang,
    status,
    receiverHasPromptPay: true,
  });

  beforeEach(() => {
    getTripHomeFor.mockResolvedValue(home({ phase: "settling" }));
  });

  it("lists the viewer's transfers, the primary opens the first one's card, and sent ones wait", async () => {
    getSettlementFor.mockResolvedValue(settling([mine("x1", party("m3", "บอม"), 120_000), mine("x2", party("m4", "ต้น"), 80_000, "sent")]));
    render(await PayScreen(props));
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain("บอม");
    expect(rows[0]!.textContent).toContain(format(t.row.transferSub, { name: "บอม" }));
    expect(rows[1]!.textContent).toContain(format(th.settlement.section.waitingLine, { name: "ต้น" }));
    expect(screen.getByRole("link", { name: format(t.pay, { name: "บอม", amount: "฿1,200" }) }).getAttribute("href")).toBe("/trips/t1/settlement?transfer=x1&from=pay");
  });

  it("a Settlement that is being worked on shows today's try-again notice and no transfer", async () => {
    getSettlementFor.mockResolvedValue({ tryAgain: true });
    render(await PayScreen(props));
    expect(screen.getByRole("alert").textContent).toContain(th.settlement.tryAgain.body);
    expect(screen.queryByRole("link", { name: /^จ่ายให้/ })).toBeNull();
  });

  it("with everything sent or received: the empty state says the transfers are cleared", async () => {
    getSettlementFor.mockResolvedValue(settling([mine("x1", party("m3", "บอม"), 120_000, "received")]));
    render(await PayScreen(props));
    expect(screen.getByRole("heading", { name: t.empty.title })).toBeTruthy();
    expect(screen.getByText(th.settlement.section.allDone)).toBeTruthy();
  });
});
