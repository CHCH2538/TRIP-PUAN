// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatThaiDate } from "@/domain/thai-date";
import { removeMyPersonalAccount, setMyPersonalAccount } from "@/server/data/account-promptpay";
import type { MutationContext } from "@/server/data/mutation";
import { getSettlementFor, startSettlement, type SettlementView } from "@/server/data/settlement";
import { createTrip } from "@/server/data/trips";
import { format, getStrings } from "@/strings";
import { fakeTablesDb } from "@/test/fake-tables-db";

// The real Settlement page on the real data layer and a fake database: what the payer sees when the
// payee's own PromptPay (SUC-38) changed lately (SUC-48), including a number added after a removal.
const state = vi.hoisted(() => ({ fake: null as ReturnType<typeof fakeTablesDb> | null, actor: null as MutationContext["actor"] }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/server/auth/session", () => ({ getActor: async () => state.actor, requireActor: async () => state.actor }));
vi.mock("@/server/data/db", () => ({ tablesDb: () => state.fake!.db }));
vi.mock("@/server/app-url", () => ({ appUrl: (path: string) => `https://trippuan.example${path}` }));
vi.mock("@/lib/liff", () => ({ canShareToLine: async () => false, shareToLine: vi.fn() }));
vi.mock("./actions", () => ({ markTransferSentAction: vi.fn(), receiveTransferAction: vi.fn(), startSettlementAction: vi.fn() }));
vi.mock("@/server/qr-svg", () => ({ qrSvg: () => "<svg/>" }));

const { default: SettlementPage } = await import("./page");

// Obviously fake test values only (the repo is public).
const TON = { userId: "U0123456789abcdef0123456789abcdef", name: "ต้น" };
const PRAE = { userId: "Ufedcba9876543210fedcba9876543210", name: "แพร" };
const GUY = { userId: "U11111111111111111111111111111111", name: "กาย" };
/** Signed in with LINE just now: a change of PromptPay needs a fresh sign-in (SUC-48). */
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor: actor && { ...actor, signedInAt: new Date().toISOString() }, db: state.fake!.db });
const notice = (date: string) => format(getStrings().receivingAccount.notice.title, { name: "แพร", date: formatThaiDate(date) });

/**
 * Trip 3..7 Apr 2027 by ต้น, with แพร and กาย. แพร paid ฿500 for กาย and set her PromptPay on 1 Apr;
 * `then` runs on 8 Apr (Settling), when ต้น starts the Settlement. กาย opens his transfer to แพร on 9 Apr.
 */
async function guyOpensHisTransfer(then: () => Promise<unknown>) {
  vi.setSystemTime(new Date("2027-04-01T03:00:00Z"));
  const { tripId } = await createTrip.execute(as(TON), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const fake = state.fake!;
  fake.tables("members").push({ $id: "m-prae", tripId, userId: PRAE.userId, name: PRAE.name, leftAt: null });
  fake.tables("members").push({ $id: "m-guy", tripId, userId: GUY.userId, name: GUY.name, leftAt: null });
  fake.tables("side_expenses").push({ $id: "se-1", $createdAt: "2027-04-05T03:00:00.000Z", tripId, title: "ค่านวด", amountSatang: 50_000, spentOn: "2027-04-05", categoryId: "other", note: null, paidByMemberId: "m-prae" });
  fake.tables("side_expense_shares").push({ $id: "se-1-s", tripId, sideExpenseId: "se-1", memberId: "m-guy", amountSatang: 50_000 });
  await setMyPersonalAccount.execute(as(PRAE), { promptPayId: "0898765432" });

  vi.setSystemTime(new Date("2027-04-08T03:00:00Z"));
  await then();
  await startSettlement.execute(as(TON), { tripId });

  vi.setSystemTime(new Date("2027-04-09T03:00:00Z"));
  state.actor = GUY;
  const view = (await getSettlementFor(as(GUY), tripId)) as SettlementView;
  const toPrae = view.transfers.find((t) => t.from.kind === "member" && t.from.isMe && t.to.kind === "member" && t.to.memberId === "m-prae")!;
  render(await SettlementPage({ params: Promise.resolve({ tripId }), searchParams: Promise.resolve({ transfer: toPrae.transferId }) } as PageProps<"/trips/[tripId]/settlement">));
}

beforeEach(() => {
  state.fake = fakeTablesDb();
  state.actor = null;
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the Settlement page: the payee's PromptPay changed lately (SUC-38, SUC-48)", () => {
  it("tells the payer when the payee removed their number and added another", async () => {
    await guyOpensHisTransfer(async () => {
      await removeMyPersonalAccount.execute(as(PRAE), {});
      await setMyPersonalAccount.execute(as(PRAE), { promptPayId: "1101700230708" });
    });
    expect(screen.getByText(notice("2027-04-08"))).toBeTruthy();
  });

  it("tells the payer when the payee removed their number and added the same one again", async () => {
    await guyOpensHisTransfer(async () => {
      await removeMyPersonalAccount.execute(as(PRAE), {});
      await setMyPersonalAccount.execute(as(PRAE), { promptPayId: "0898765432" });
    });
    expect(screen.getByText(notice("2027-04-08"))).toBeTruthy();
  });

  it("says nothing after a true first save", async () => {
    await guyOpensHisTransfer(async () => undefined);
    expect(screen.queryByText(notice("2027-04-01"))).toBeNull();
    expect(screen.queryByText(getStrings().receivingAccount.notice.body)).toBeNull();
  });
});
