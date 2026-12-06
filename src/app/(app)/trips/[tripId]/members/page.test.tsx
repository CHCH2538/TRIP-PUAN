// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BalancesView } from "@/server/data/balance";
import type { MembersPage as MembersData, MemberView } from "@/server/data/members";
import { format } from "@/strings/format";
import { getStrings } from "@/strings";
import type { MaskedBankAccount } from "@/domain/bank-account";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";

vi.mock("next/navigation", () => ({ notFound: vi.fn(), useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/server/auth/session", () => ({ requireActor: vi.fn(async () => ({ userId: "U1", name: "ต้น" })) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
// No unproven forced login (SUC-59): the usual fresh sign-in prompt. Covered in holder-request.test.tsx.
vi.mock("@/server/auth/fresh-sign-in-retry", () => ({ freshSignInRetryFor: async () => undefined }));
vi.mock("./actions", () => ({
  addNameOnlyMemberAction: vi.fn(),
  removeMemberAction: vi.fn(),
  proposeMoneyHolderAction: vi.fn(),
  cancelMoneyHolderRequestAction: vi.fn(),
  acceptMoneyHolderAction: vi.fn(),
  declineMoneyHolderRequestAction: vi.fn(),
  approveClaimAction: vi.fn(),
  rejectClaimAction: vi.fn(),
  markMemberLeftAction: vi.fn(),
  bringBackMemberAction: vi.fn(),
}));
const listMembers = vi.fn(async (): Promise<MembersData | null> => null);
vi.mock("@/server/data/members", () => ({ listMembersFor: () => listMembers() }));
const balances = vi.fn(
  async (): Promise<BalancesView | null> => ({
    balances: new Map([
      ["m1", { balanceSatang: 50_000, hasShares: true }],
      ["m2", { balanceSatang: -50_000, hasShares: true }],
      ["m3", { balanceSatang: null, hasShares: false }],
    ]),
    poolSatang: 0,
    shortfallSatang: 0,
  }),
);
vi.mock("@/server/data/balance", () => ({ listBalancesFor: () => balances() }));
const tripAccount = vi.fn(async (): Promise<{ method: MaskedReceivingMethod | null } | null> => null);
const holderRequest = vi.fn(async (): Promise<{ requestedBy: string; currentHolder: string } | null> => null);
const cancelled = vi.fn(async (): Promise<{ holder: string } | null> => null);
vi.mock("@/server/data/pool-wallets", () => ({
  getMoneyHolderRequestFor: () => holderRequest(),
  getHolderRequestCancelledFor: () => cancelled(),
  getTripAccountFor: () => tripAccount(),
}));
type MyAccount = Awaited<ReturnType<typeof import("@/server/data/account-promptpay").getMyPersonalAccountFor>>;
const myAccount = vi.fn(async (): Promise<MyAccount> => ({ method: null, waiting: null, rowWithNoMethodInUse: false }));
vi.mock("@/server/data/account-promptpay", () => ({ getMyPersonalAccountFor: () => myAccount() }));

const { default: MembersPage } = await import("./page");
const t = getStrings().members;
/** The Members' rows, without the viewer's own PromptPay row (SUC-38) above them. */
const memberRows = () => screen.getAllByRole("listitem").filter((li) => !within(li).queryByText(getStrings().myPromptPay.row.title));

const member = (overrides: Partial<MemberView>): MemberView => ({
  id: "m",
  name: "x",
  isMe: false,
  isCreator: false,
  isMoneyHolder: false,
  isNameOnly: false,
  isPendingMoneyHolder: false,
  hasMoneyRecorded: false,
  ...overrides,
});

const data = (isViewerCreator: boolean): MembersData => ({
  phase: "trip",
  isViewerCreator,
  isMoneyHolderLocked: false,
  closed: false,
  members: [
    member({ id: "m1", name: "ต้น", isCreator: true, isMe: isViewerCreator }),
    member({ id: "m2", name: "แพร", isMoneyHolder: true, isMe: !isViewerCreator }),
    member({ id: "m3", name: "จูน", isNameOnly: true }),
  ],
  pendingClaims: [],
});

/** The Trip menu's links in order: [href, aria-current]. Independent of the labels' catalogue joiners. */
const tabLinks = () =>
  [...screen.getByRole("navigation", { name: "เมนูทริป" }).querySelectorAll("a")].map((a) => [a.getAttribute("href"), a.getAttribute("aria-current")]);

const props = { params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve({}) } as PageProps<"/trips/[tripId]/members">;

afterEach(cleanup);

describe("Members page (S16)", () => {
  it("shows everyone with their roles in words", async () => {
    listMembers.mockResolvedValueOnce(data(false));
    render(await MembersPage(props));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("สมาชิก (3)");
    const rows = memberRows();
    expect(within(rows[0]!).getByText(t.list.creator)).toBeTruthy();
    expect(within(rows[1]!).getByText("แพร (ฉัน)")).toBeTruthy();
    expect(within(rows[1]!).getByText(t.list.moneyHolder)).toBeTruthy();
    expect(within(rows[2]!).getByText(t.list.nameOnly)).toBeTruthy();
  });

  it("shows the Trip's tabs with สมาชิก the current one, and no แผน once settling", async () => {
    listMembers.mockResolvedValueOnce(data(false));
    render(await MembersPage(props));
    expect(tabLinks()).toEqual([
      ["/trips/t1", null],
      ["/trips/t1/pool-log", null],
      ["/trips/t1/itinerary", null],
      ["/trips/t1/members", "page"],
    ]);
    cleanup();
    listMembers.mockResolvedValueOnce({ ...data(false), phase: "closed" });
    render(await MembersPage(props));
    expect(tabLinks()).toEqual([
      ["/trips/t1", null],
      ["/trips/t1/pool-log", null],
      ["/trips/t1/members", "page"],
    ]);
  });

  describe("the สมาชิก badge on the bar (SUC-104)", () => {
    const badgeOf = () => within(screen.getByRole("navigation", { name: "เมนูทริป" })).getByRole("link", { name: /สมาชิก/ }).textContent;
    const claim = (id: string) => ({ id, memberId: "m3", memberName: "จูน", claimantName: "มด" });

    it("counts the claims waiting for the Trip creator, and a Money holder request the viewer was asked", async () => {
      listMembers.mockResolvedValueOnce({ ...data(true), pendingClaims: [claim("c1"), claim("c2")] });
      holderRequest.mockResolvedValueOnce({ requestedBy: "ต้น", currentHolder: "แพร" });
      render(await MembersPage(props));
      expect(badgeOf()).toContain("3 รายการรอคุณตอบ");
    });

    it("has none when nothing waits", async () => {
      listMembers.mockResolvedValueOnce(data(false));
      render(await MembersPage(props));
      expect(badgeOf()).not.toContain("รอคุณตอบ");
    });

    it("has none on a Closed Trip or for a Left member, whatever waits", async () => {
      holderRequest.mockResolvedValue({ requestedBy: "ต้น", currentHolder: "แพร" });
      const closed = { ...data(true), phase: "closed" as const, closed: true, pendingClaims: [claim("c1")] };
      listMembers.mockResolvedValueOnce(closed);
      render(await MembersPage(props));
      expect(badgeOf()).not.toContain("รอคุณตอบ");
      cleanup();
      const open = data(true);
      listMembers.mockResolvedValueOnce({ ...open, members: open.members.map((m) => (m.isMe ? { ...m, isLeft: true } : m)), pendingClaims: [claim("c1")] });
      render(await MembersPage(props));
      expect(badgeOf()).not.toContain("รอคุณตอบ");
      holderRequest.mockResolvedValue(null);
    });
  });

  it("shows every Member's Balance, each opening its breakdown, and the Pool line", async () => {
    listMembers.mockResolvedValueOnce(data(false));
    render(await MembersPage(props));
    const rows = memberRows();
    expect(within(rows[0]!).getByText(getStrings().balance.word.owed)).toBeTruthy();
    expect(within(rows[1]!).getByText(getStrings().balance.word.owes)).toBeTruthy();
    expect(within(rows[2]!).getByText(getStrings().balance.summary.nothingRecorded)).toBeTruthy();
    expect(screen.getByRole("link", { name: /จูน/ })).toHaveProperty("href", expect.stringMatching(/\/trips\/t1\/balance\/m3\?from=members$/));
    expect(screen.getByText(getStrings().balance.summary.pool)).toBeTruthy();
    expect(screen.queryByText("ทุกคนในทริปเห็นรายชื่อและยอดของกันและกัน")).toBeNull();
  });

  it("is not found when the Balances can't be read for this viewer", async () => {
    listMembers.mockResolvedValueOnce(data(false));
    balances.mockResolvedValueOnce(null);
    await MembersPage(props).catch(() => null); // the mocked notFound does not throw
    const { notFound } = await import("next/navigation");
    expect(notFound).toHaveBeenCalled();
  });

  it("gives a Member no management actions", async () => {
    listMembers.mockResolvedValueOnce(data(false));
    render(await MembersPage(props));
    expect(screen.queryByText(t.list.addName)).toBeNull();
    expect(screen.queryByRole("link", { name: t.list.inviteLink })).toBeNull();
    expect(screen.queryAllByRole("link", { name: /แพร|จูน/ }).map((a) => a.getAttribute("href"))).toEqual(["/trips/t1/balance/m2?from=members", "/trips/t1/balance/m3?from=members"]);
  });

  it("gives the Trip creator add, invite link and a sheet per Member", async () => {
    listMembers.mockResolvedValueOnce(data(true));
    render(await MembersPage(props));
    expect(screen.getByText(t.list.addName)).toBeTruthy();
    expect(screen.getByRole("link", { name: t.list.inviteLink })).toHaveProperty("href", expect.stringMatching(/\/trips\/t1\/invite$/));
    expect(screen.getByRole("link", { name: /จูน/ })).toHaveProperty("href", expect.stringMatching(/\/trips\/t1\/members\?member=m3$/));
  });

  it("opens a Member's sheet: a name-only Member can be removed but can't hold the money", async () => {
    listMembers.mockResolvedValueOnce(data(true));
    render(await MembersPage({ ...props, searchParams: Promise.resolve({ member: "m3" }) }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText(t.sheet.holderNeedsLine)).toBeTruthy();
    expect(within(sheet).getByRole("link", { name: /ลบจูนออกจากทริป/ })).toHaveProperty("href", expect.stringMatching(/member=m3&step=remove$/));
  });

  it("never offers to remove the Money holder", async () => {
    listMembers.mockResolvedValueOnce(data(true));
    render(await MembersPage({ ...props, searchParams: Promise.resolve({ member: "m2", step: "remove" }) }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText(t.sheet.cantRemove)).toBeTruthy();
    expect(within(sheet).queryByRole("button", { name: /ลบแพรออก/ })).toBeNull();
  });

  it("shows who was asked to be Money holder, and the Trip creator can withdraw it", async () => {
    const asked = data(true);
    asked.members[2] = member({ id: "m4", name: "บีม", isPendingMoneyHolder: true });
    listMembers.mockResolvedValueOnce(asked);
    render(await MembersPage({ ...props, searchParams: Promise.resolve({ member: "m4" }) }));
    expect(screen.getByText(t.list.pendingHolder)).toBeTruthy();
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("รอบีมตอบรับเป็นคนถือเงิน")).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: t.sheet.cancelRequest })).toBeTruthy();
    expect(within(sheet).queryByRole("link", { name: /ขอให้เป็นคนถือเงิน/ })).toBeNull();
  });

  it("asks a LINE Member to be Money holder without any PromptPay field", async () => {
    const withLine = data(true);
    withLine.members[2] = member({ id: "m4", name: "บีม" });
    listMembers.mockResolvedValueOnce(withLine);
    render(await MembersPage({ ...props, searchParams: Promise.resolve({ member: "m4", step: "holder" }) }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByRole("button", { name: "ส่งคำขอให้บีม" })).toBeTruthy();
    expect(within(sheet).queryByRole("textbox")).toBeNull();
  });

  it("prompts the asked Member to choose the Trip account", async () => {
    listMembers.mockResolvedValueOnce(data(false));
    holderRequest.mockResolvedValueOnce({ requestedBy: "ต้น", currentHolder: "แพร" });
    render(await MembersPage(props));
    expect(screen.getByRole("heading", { name: "ต้นขอให้คุณเป็นคนถือเงิน" })).toBeTruthy();
    // SUC-86: the account is chosen, not only typed; with none saved the separate account's field is open.
    const field = screen.getByRole("textbox", { name: getStrings().createTrip.money.promptPay });
    expect(field.getAttribute("inputmode")).toBe("numeric");
    expect(field.getAttribute("placeholder")).toBe(getStrings().createTrip.money.promptPayPlaceholder);
    expect(screen.getByRole("button", { name: t.request.accept })).toBeTruthy();
    expect(screen.getByRole("button", { name: t.request.decline })).toBeTruthy();
  });

  it("shows waiting claims to the Trip creator only, by name", async () => {
    const claims = [{ id: "c1", memberId: "m3", memberName: "จูน", claimantName: "จูนจูน" }];
    listMembers.mockResolvedValueOnce({ ...data(true), pendingClaims: claims });
    render(await MembersPage(props));
    expect(screen.getByText("จูนจูนขอเป็นจูน")).toBeTruthy();
    expect(screen.getByRole("button", { name: t.claims.approve })).toBeTruthy();
    cleanup();
    listMembers.mockResolvedValueOnce({ ...data(false), pendingClaims: claims });
    render(await MembersPage(props));
    expect(screen.queryByText("จูนจูนขอเป็นจูน")).toBeNull();
  });

  it("gives the current Money holder their way in to the Trip account, masked, at the top under 'เงินกองกลาง' (SUC-48, SUC-86)", async () => {
    listMembers.mockResolvedValueOnce(data(false));
    tripAccount.mockResolvedValueOnce({ method: { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5678" as MaskedPromptPayId, last4: "5678" } });
    render(await MembersPage(props));
    const row = document.querySelector('a[href="/trips/t1/promptpay"]')!;
    expect(row).not.toBeNull();
    // The sub-line is whole, with the half that says who pays into it: it may wrap, so it is never cut.
    expect(row.textContent).toContain("พร้อมเพย์ ···· 5678 · สมาชิกโอนเงินกองกลางเข้าบัญชีนี้");
    expect(row.querySelector(".truncate, [class*='line-clamp'], [class*='text-ellipsis']")).toBeNull();
    const pool = screen.getByRole("heading", { name: t.list.poolSection });
    const mine = screen.getByRole("heading", { name: t.list.mineSection });
    // Top and bottom of the screen: the Trip row before every Member, the Personal row after them all.
    const order = (a: Node, b: Node) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(order(pool, screen.getByRole("link", { name: /จูน/ }))).toBeTruthy();
    expect(order(screen.getByRole("link", { name: /จูน/ }), mine)).toBeTruthy();
    expect(pool.closest("section")?.contains(document.querySelector('a[href="/account/promptpay?from=t1"]'))).toBe(false);
    expect(mine.closest("section")?.contains(document.querySelector('a[href="/account/promptpay?from=t1"]'))).toBe(true);
  });

  it("a Trip account that is a bank account reads as bank and last 4 on the Trip row", async () => {
    listMembers.mockResolvedValueOnce(data(false));
    tripAccount.mockResolvedValueOnce({ method: { kind: "bank", account: { bankCode: "004", last4: "7890", shortName: "บุญมา ส." } as MaskedBankAccount } });
    render(await MembersPage(props));
    expect(document.querySelector('a[href="/trips/t1/promptpay"]')?.textContent).toContain("กสิกรไทย ···· 7890 · สมาชิกโอนเงินกองกลางเข้าบัญชีนี้");
  });

  it("with no Trip account yet, the Trip creator who holds the role gets the first-set row and the way to choose the Money holder", async () => {
    listMembers.mockResolvedValueOnce(data(true));
    tripAccount.mockResolvedValueOnce({ method: null });
    render(await MembersPage(props));
    expect(document.querySelector('a[href="/trips/t1/promptpay"]')?.textContent).toContain(getStrings().moneyHolder.notSet);
    expect(screen.getByRole("link", { name: t.pick.open }).getAttribute("href")).toBe("/trips/t1/members/holder");
    cleanup();

    // Once a Trip account is set, or for anyone who isn't the Money holder, there is no such row.
    listMembers.mockResolvedValueOnce(data(true));
    tripAccount.mockResolvedValueOnce({ method: { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5678" as MaskedPromptPayId, last4: "5678" } });
    render(await MembersPage(props));
    expect(screen.queryByRole("link", { name: t.pick.open })).toBeNull();
    cleanup();
    listMembers.mockResolvedValueOnce(data(true));
    render(await MembersPage(props));
    expect(screen.queryByRole("link", { name: t.pick.open })).toBeNull();
    expect(screen.queryByRole("heading", { name: t.list.poolSection })).toBeNull();
  });

  it("once money has moved, the reason line stands in place of the way to choose the Money holder", async () => {
    listMembers.mockResolvedValueOnce({ ...data(true), isMoneyHolderLocked: true });
    tripAccount.mockResolvedValueOnce({ method: null });
    render(await MembersPage(props));
    expect(screen.queryByRole("link", { name: t.pick.open })).toBeNull();
    expect(screen.getByText(t.sheet.holderLockedReason)).toBeTruthy();
  });

  it("a request the lock cancelled: the asked Member reads why, with one close button and no accept or decline", async () => {
    listMembers.mockResolvedValueOnce(data(false));
    cancelled.mockResolvedValueOnce({ holder: "ต้น" });
    render(await MembersPage(props));
    expect(screen.getByText(t.request.cancelled.title)).toBeTruthy();
    expect(screen.getByText(format(t.request.cancelled.body, { holder: "ต้น" }))).toBeTruthy();
    expect(screen.getByRole("link", { name: t.request.cancelled.close }).getAttribute("href")).toBe("/trips/t1");
    expect(screen.queryByRole("button", { name: t.request.accept })).toBeNull();
    expect(screen.queryByRole("button", { name: t.request.decline })).toBeNull();
  });

  it("shows no such row to anyone else", async () => {
    listMembers.mockResolvedValueOnce(data(true));
    render(await MembersPage(props));
    expect(document.querySelector('a[href="/trips/t1/promptpay"]')).toBeNull();
  });

  it("gives every Member the way in to their own PromptPay (SUC-38), masked, and its toasts", async () => {
    listMembers.mockResolvedValueOnce(data(false));
    render(await MembersPage(props));
    expect(document.querySelector('a[href="/account/promptpay?from=t1"]')?.textContent).toContain(getStrings().myPromptPay.row.none);
    cleanup();
    listMembers.mockResolvedValueOnce(data(true));
    myAccount.mockResolvedValueOnce({ method: { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5432" as MaskedPromptPayId, last4: "5432" }, waiting: null, rowWithNoMethodInUse: false });
    render(await MembersPage({ ...props, searchParams: Promise.resolve({ promptPay: "changed" }) }));
    expect(document.querySelector('a[href="/account/promptpay?from=t1"]')?.textContent).toContain("พร้อมเพย์ ···· 5432 · เพื่อนโอนคืนให้คุณเข้าบัญชีนี้ ทุกทริป");
    expect(await screen.findByText(getStrings().myPromptPay.toast.changed)).toBeTruthy();
    cleanup();
    // SUC-87: a bank account on file shows by bank and last 4 digits, not as "not added".
    listMembers.mockResolvedValueOnce(data(true));
    myAccount.mockResolvedValueOnce({ method: { kind: "bank", account: { bankCode: "004", last4: "7890", shortName: "บุญมา ส." } as MaskedBankAccount }, waiting: null, rowWithNoMethodInUse: false });
    render(await MembersPage(props));
    const row = document.querySelector('a[href="/account/promptpay?from=t1"]')?.textContent;
    expect(row).toContain("กสิกรไทย ···· 7890");
    expect(row).not.toContain(getStrings().myPromptPay.row.none);
  });

  it("says the account changed after a change", async () => {
    listMembers.mockResolvedValueOnce(data(false));
    render(await MembersPage({ ...props, searchParams: Promise.resolve({ accountChanged: "1" }) }));
    expect(await screen.findByText(getStrings().receivingAccount.change.toast)).toBeTruthy();
  });

  describe("Left member (SUC-26)", () => {
    const l = getStrings().leftMember;
    const withMoney = (extra: Partial<MemberView> = {}) => {
      const page = data(true);
      page.members[2] = member({ id: "m4", name: "บีม", hasMoneyRecorded: true, ...extra });
      return page;
    };

    it("offers to record that a Member with money recorded left, as its own step", async () => {
      listMembers.mockResolvedValueOnce(withMoney());
      render(await MembersPage({ ...props, searchParams: Promise.resolve({ member: "m4" }) }));
      const sheet = await screen.findByRole("dialog");
      expect(within(sheet).getByRole("link", { name: /บันทึกว่าบีมออกจากทริป/ })).toHaveProperty("href", expect.stringMatching(/member=m4&step=leave$/));
    });

    it("opens the leave step from the URL", async () => {
      listMembers.mockResolvedValueOnce(withMoney());
      render(await MembersPage({ ...props, searchParams: Promise.resolve({ member: "m4", step: "leave" }) }));
      const sheet = await screen.findByRole("dialog");
      expect(within(sheet).getByRole("button", { name: l.confirm.submit })).toBeTruthy();
    });

    it("marks a Left member on their row and offers to bring them back", async () => {
      listMembers.mockResolvedValueOnce(withMoney({ isLeft: true }));
      render(await MembersPage(props));
      expect(within(memberRows()[2]!).getByText(l.pill)).toBeTruthy();
      cleanup();
      listMembers.mockResolvedValueOnce(withMoney({ isLeft: true }));
      render(await MembersPage({ ...props, searchParams: Promise.resolve({ member: "m4" }) }));
      const sheet = await screen.findByRole("dialog");
      expect(within(sheet).getByRole("button", { name: "เอาบีมกลับเข้าทริป" })).toBeTruthy();
    });
  });
});
