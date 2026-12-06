// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TOAST_ANNOUNCE_DELAY } from "@/components/tp/toast";
import type { AdvanceView } from "@/server/data/advances";
import { locales } from "@/strings";
import { StringsProvider } from "@/strings/client";

class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
// The session's language. A page sets it with getLocale(); React's server-only cache that holds it
// for the helpers doesn't exist in jsdom, so this stands in for both: unset is Thai.
let sessionLocale: "th" | "en" | undefined;
vi.mock("@/server/locale", async () => {
  const { locales } = await import("@/strings");
  return { getLocale: async () => sessionLocale ?? "th", getRequestStrings: () => locales[sessionLocale ?? "th"] };
});
const requireActor = vi.fn(async (returnTo: string) => ({ userId: "U1", name: returnTo }));
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const getAdvanceFor = vi.fn<(ctx: unknown, tripId: string, expenseId: string) => Promise<AdvanceView | null>>(async () => null);
vi.mock("@/server/data/advances", () => ({
  getAdvanceFor: (ctx: unknown, tripId: string, expenseId: string) => getAdvanceFor(ctx, tripId, expenseId),
}));
vi.mock("../../expenses/actions", () => ({
  addExpenseCategoryAction: async () => null,
  attachReceiptAction: async () => null,
  waiveReceiptAction: async () => null,
}));
// Each action answers what the test sets: the bound arguments arrive first, so the calls show what the page bound.
type Answer = { ok: false; error: string; issues?: Array<{ path: string; code: string }> };
let answer: Answer = { ok: false, error: "failed" };
const actions = {
  approveAdvanceAction: vi.fn<(...args: unknown[]) => Promise<Answer>>(async () => answer),
  rejectAdvanceAction: vi.fn<(...args: unknown[]) => Promise<Answer>>(async () => answer),
  updateAdvanceAction: vi.fn<(...args: unknown[]) => Promise<Answer>>(async () => answer),
  deleteAdvanceAction: vi.fn<(...args: unknown[]) => Promise<Answer>>(async () => answer),
  recordAdvanceRepaymentAction: vi.fn<(...args: unknown[]) => Promise<Answer>>(async () => answer),
};
vi.mock("../actions", () => actions);

const { default: AdvancePage } = await import("./page");

const V = "0123456789abcdef";
const TON = { memberId: "m1", displayName: "ต้น" };
const PRAE = { memberId: "m2", displayName: "แพร" };
const GUY = { memberId: "m3", displayName: "Guy" };

type Rights = Partial<Omit<AdvanceView, "advance">>;
/** Guy's ฿500 Advance, split with ต้น and Guy, as `viewer` sees it. */
function view(viewer: typeof TON, advance: Partial<AdvanceView["advance"]> = {}, rights: Rights = {}): AdvanceView {
  const me = (m: typeof TON) => (m.memberId === viewer.memberId ? { ...m, isViewer: true } : m);
  return {
    advance: {
      expenseId: "x1",
      title: "ค่าน้ำแข็ง",
      satang: 50_000,
      spentOn: "2027-01-01",
      category: { categoryId: "drinks", name: "เครื่องดื่ม", defaultKey: "drinks" },
      paidBy: me(GUY),
      recordedAt: "2027-01-01T03:00:00.000Z",
      status: "pending",
      shares: [
        { member: me(TON), satang: 25_000 },
        { member: me(GUY), satang: 25_000 },
      ],
      chargedToAll: false,
      repayments: [],
      owedSatang: 50_000,
      isEdited: false,
      receipt: { imageSrc: "/api/trips/t1/expenses/x1/receipt" },
      receiptWaiver: null,
      isIncomplete: false,
      ...advance,
    },
    viewer: me(viewer),
    approvers: { kind: "holder", name: "แพร" },
    form: null,
    canAttachReceipt: false,
    canWaiveReceipt: false,
    canEdit: false,
    canDelete: false,
    canDecide: false,
    hasReceiptOrWaiver: true,
    canRepay: false,
    version: V,
    ...rights,
  };
}

const FORM: NonNullable<AdvanceView["form"]> = {
  members: [TON, PRAE, { ...GUY, isViewer: true }],
  categories: [{ categoryId: "drinks", name: "เครื่องดื่ม", defaultKey: "drinks" }],
  defaultCategoryId: "drinks",
  today: "2027-01-02",
  initial: { title: "ค่าน้ำแข็ง", satang: 50_000, spentOn: "2027-01-01", categoryId: "drinks", chargedTo: [TON.memberId, GUY.memberId] },
  canAddCategory: false,
};

const props = (query: Record<string, string> = {}) =>
  ({ params: Promise.resolve({ tripId: "t1", advanceId: "x1" }), searchParams: Promise.resolve(query) }) as PageProps<"/trips/[tripId]/advances/[advanceId]">;

const submit = async () => {
  await act(async () => {
    fireEvent.submit(screen.getByRole("dialog").querySelector("form")!);
  });
};

beforeAll(() => {
  // The sheets (vaul) ask for these; jsdom has neither.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
beforeEach(() => {
  answer = { ok: false, error: "failed" };
  for (const action of Object.values(actions)) action.mockClear();
});
afterEach(() => {
  cleanup();
  sessionLocale = undefined;
});

describe("Advance page (SUC-22)", () => {
  it("asks for sign-in back to the Advance, and is not found for anyone not allowed to see it (a waiting one included)", async () => {
    // getAdvanceFor answers null for a Member who isn't its payer, the Trip creator or the Money holder.
    await expect(AdvancePage(props())).rejects.toBeInstanceOf(NotFound);
    expect(requireActor).toHaveBeenCalledWith("/trips/t1/advances/x1");
    expect(getAdvanceFor).toHaveBeenLastCalledWith({}, "t1", "x1");
  });

  it("never offers its payer approve or reject on their own Advance, even from the URL", async () => {
    getAdvanceFor.mockResolvedValue(view(GUY, {}, { canEdit: true, canDelete: true, form: FORM, canAttachReceipt: true }));
    render(await AdvancePage(props({ reject: "1" })));
    expect(screen.getByText("ค่าน้ำแข็ง", { selector: "h2" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "อนุมัติ" })).toBeNull();
    expect(screen.queryByRole("link", { name: "ไม่อนุมัติ" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("link", { name: /แก้ไขสำรองจ่าย/ }).getAttribute("href")).toBe("/trips/t1/advances/x1?edit=1");
  });

  it("binds the version into approve, and shows the changed notice when it moved on", async () => {
    getAdvanceFor.mockResolvedValue(view(TON, {}, { canDecide: true }));
    render(await AdvancePage(props({ from: "approvals" })));
    expect(screen.getByRole("link", { name: "ไม่อนุมัติ" }).getAttribute("href")).toBe("/trips/t1/advances/x1?from=approvals&reject=1");
    answer = { ok: false, error: "invalid", issues: [{ path: "version", code: "changed" }] };
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "อนุมัติ" }));
    });
    expect(actions.approveAdvanceAction.mock.calls[0]!.slice(0, 4)).toEqual(["t1", "x1", V, "detail"]);
    expect(screen.getByText("มีคนเปลี่ยนสำรองจ่ายนี้ก่อนคุณ")).toBeTruthy();
  });

  it("says why approving was refused when the Receipt went meanwhile", async () => {
    getAdvanceFor.mockResolvedValue(view(PRAE, {}, { canDecide: true }));
    render(await AdvancePage(props()));
    answer = { ok: false, error: "invalid", issues: [{ path: "receipt", code: "receipt-required" }] };
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "อนุมัติ" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("ยังอนุมัติไม่ได้ รายการนี้ไม่มีรูปใบเสร็จและยังไม่ได้ยกเว้น");
  });

  it("binds the version into reject, edit, delete and pay back", async () => {
    getAdvanceFor.mockResolvedValue(view(TON, {}, { canDecide: true }));
    render(await AdvancePage(props({ reject: "1" })));
    fireEvent.change(screen.getByRole("textbox", { name: /เหตุผล/ }), { target: { value: "ยอดผิด" } });
    await submit();
    expect(actions.rejectAdvanceAction.mock.calls[0]!.slice(0, 4)).toEqual(["t1", "x1", V, "detail"]);
    cleanup();

    getAdvanceFor.mockResolvedValue(view(GUY, {}, { canEdit: true, canDelete: true, form: FORM }));
    render(await AdvancePage(props({ edit: "1" })));
    await submit();
    expect(actions.updateAdvanceAction.mock.calls[0]!.slice(0, 3)).toEqual(["t1", "x1", V]);
    cleanup();

    render(await AdvancePage(props({ delete: "1" })));
    await submit();
    expect(actions.deleteAdvanceAction.mock.calls[0]!.slice(0, 3)).toEqual(["t1", "x1", V]);
    cleanup();

    const approved = { status: "approved" as const, decision: { byName: "ต้น", at: "2027-01-01T04:00:00.000Z" } };
    getAdvanceFor.mockResolvedValue(view(PRAE, approved, { canRepay: true, canEdit: true }));
    render(await AdvancePage(props({ payBack: "1" })));
    await submit();
    expect(actions.recordAdvanceRepaymentAction.mock.calls[0]!.slice(0, 3)).toEqual(["t1", "x1", V]);
  });

  it("an approved Advance: the pay-backs by who recorded them, its Receipt fixed, no pay back on the Money holder's own", async () => {
    const approved: Partial<AdvanceView["advance"]> = {
      status: "approved",
      decision: { byName: "ต้น", at: "2027-01-01T04:00:00.000Z" },
      repayments: [{ repaymentId: "r1", satang: 10_000, paidOn: "2027-01-02", recordedBy: PRAE }],
      owedSatang: 40_000,
      receipt: null,
      receiptWaiver: null,
      isIncomplete: true,
    };
    // Even if the data said otherwise, the page never offers attach or waive once approved.
    getAdvanceFor.mockResolvedValue(view(PRAE, approved, { canRepay: false, canAttachReceipt: true, canWaiveReceipt: true }));
    render(await AdvancePage(props({ payBack: "1", receipt: "1", waive: "1", paidBack: "r1" })));
    expect(screen.getByText("แพรคืนให้")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /คืนเงินให้/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /แนบรูปใบเสร็จ/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /ยกเว้นใบเสร็จ/ })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    // The toast's amount comes from the record the query names.
    await act(() => new Promise((resolve) => setTimeout(resolve, TOAST_ANNOUNCE_DELAY + 50)));
    expect(screen.getByRole("status").textContent).toBe("บันทึกแล้ว คืนเงินให้ Guy ฿100");
  });

  describe("an own-money cost (SUC-84)", () => {
    const own: Partial<AdvanceView["advance"]> = {
      status: "approved",
      ownMoney: true,
      ownMoneyChange: "payer",
      decision: undefined,
      receipt: null,
      receiptWaiver: null,
      isIncomplete: true,
    };

    it("says plainly it has no Receipt: to the others that the payer hasn't attached one, to the payer that everyone can see", async () => {
      // Another Member.
      getAdvanceFor.mockResolvedValue(view(TON, own));
      render(await AdvancePage(props()));
      expect(screen.getByText("ไม่มีใบเสร็จ · Guy ยังไม่ได้แนบใบเสร็จ รายจ่ายนี้นับแล้ว")).toBeTruthy();
      // Counted at once: the explain line names no approver.
      expect(screen.getByText(/จึงนับทันที ไม่ต้องอนุมัติ กองกลางติดเงิน Guy ฿500$/)).toBeTruthy();
      expect(screen.queryByText(/รอ.*อนุมัติ$/)).toBeNull();
      // Nobody approved it: the pill says whose money, and no "approved by" row (with an empty name) is shown.
      expect(screen.getByText("จ่ายเงินตัวเอง")).toBeTruthy();
      expect(screen.queryByText("อนุมัติแล้ว")).toBeNull();
      expect(screen.queryByText("อนุมัติโดย")).toBeNull();
      cleanup();

      // The payer.
      getAdvanceFor.mockResolvedValue(view(GUY, own, { canEdit: true, canDelete: true }));
      render(await AdvancePage(props()));
      expect(screen.getByText("ไม่มีใบเสร็จ · ทุกคนในทริปเห็นว่ารายจ่ายนี้ไม่มีใบเสร็จ แนบได้ทุกเมื่อ")).toBeTruthy();
    });

    it("stops saying it once a Receipt is attached, and lets the Receipt be attached after it counts, never waived", async () => {
      getAdvanceFor.mockResolvedValue(view(GUY, { ...own, receipt: { imageSrc: "/api/trips/t1/expenses/x1/receipt" } }));
      render(await AdvancePage(props()));
      expect(screen.queryByText(/^ไม่มีใบเสร็จ ·/)).toBeNull();
      cleanup();

      getAdvanceFor.mockResolvedValue(view(GUY, own, { canAttachReceipt: true, canWaiveReceipt: true }));
      render(await AdvancePage(props({ receipt: "1", waive: "1" })));
      expect(screen.getByRole("dialog", { name: /ใบเสร็จ/ })).toBeTruthy();
      expect(screen.queryByRole("link", { name: /ยกเว้นใบเสร็จ/ })).toBeNull();
    });

    it("tells whoever can't change it who can", async () => {
      getAdvanceFor.mockResolvedValue(view(TON, own));
      render(await AdvancePage(props()));
      expect(screen.getByText("แก้หรือลบได้เฉพาะ Guy ที่ถือเงินของทริปอยู่")).toBeTruthy();
      cleanup();

      // The payer no longer holds the money: another Member sees who can; the payer is told why they can't.
      getAdvanceFor.mockResolvedValue(view(TON, { ...own, ownMoneyChange: "managers", payerIsCreator: false }));
      render(await AdvancePage(props()));
      expect(screen.getByText("แก้หรือลบได้เฉพาะคนถือเงินตอนนี้และคนสร้างทริป")).toBeTruthy();
      cleanup();

      getAdvanceFor.mockResolvedValue(view(GUY, { ...own, ownMoneyChange: "managers", payerIsCreator: false }));
      render(await AdvancePage(props()));
      expect(screen.getByText("คุณไม่ได้ถือเงินของทริปแล้ว จึงแก้หรือลบรายจ่ายนี้เองไม่ได้ คนถือเงินตอนนี้แก้ให้ได้")).toBeTruthy();
      cleanup();

      // The payer is the Trip creator: only the Money holder can, so the creator is not named.
      getAdvanceFor.mockResolvedValue(view(TON, { ...own, ownMoneyChange: "managers", payerIsCreator: true, paidBy: GUY }));
      render(await AdvancePage(props()));
      expect(screen.getByText("แก้หรือลบได้เฉพาะคนถือเงินตอนนี้")).toBeTruthy();
      expect(screen.queryByText(/และคนสร้างทริป/)).toBeNull();
    });
  });
});

describe("in an English session (SUC-98)", () => {
  it("the one-time toast and the locked line are English", async () => {
    sessionLocale = "en";
    getAdvanceFor.mockResolvedValue(
      view(TON, { status: "approved", ownMoney: true, ownMoneyChange: "payer", decision: undefined, receipt: null, receiptWaiver: null }),
    );
    const page = await AdvancePage(props({ sent: "1" }));
    render(<StringsProvider locale="en" strings={locales.en}>{page}</StringsProvider>);
    expect(screen.getByText("Only Guy, who holds the Trip's money, can edit or delete this.")).toBeTruthy();
    await act(() => new Promise((resolve) => setTimeout(resolve, TOAST_ANNOUNCE_DELAY + 50)));
    expect(screen.getByRole("status").textContent).toBe("Sent for approval");
  });
});
