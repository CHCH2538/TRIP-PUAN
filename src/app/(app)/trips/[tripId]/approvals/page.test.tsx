// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TOAST_ANNOUNCE_DELAY } from "@/components/tp/toast";
import { locales } from "@/strings";
import { StringsProvider } from "@/strings/client";
import type { ActionResult } from "@/lib/action-result";
import type { AdvanceView, PendingAdvance } from "@/server/data/advances";
import type { SlipDecision, SlipToReview } from "@/server/data/slip-review";
import type { CelebrationToShareView } from "../_components/load-celebration-share";

class Redirect extends Error {}
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));
// The session's language, as getLocale() sets it for a page (SUC-100).
let sessionLocale: "th" | "en" | undefined;
vi.mock("@/server/locale", async () => {
  const { locales } = await import("@/strings");
  return { getLocale: async () => sessionLocale ?? "th", getRequestStrings: () => locales[sessionLocale ?? "th"] };
});
vi.mock("@/server/auth/session", () => ({ requireActor: vi.fn(async () => ({ userId: "U1", name: "แพร" })) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
type Queue = { slips: SlipToReview[]; isHolderChanging: boolean; holderName: string } | null;
const listSlipsToReviewFor = vi.fn(async (): Promise<Queue> => null);
const getSlipDecisionFor = vi.fn<(...args: unknown[]) => Promise<SlipDecision | null>>(async () => null);
vi.mock("@/server/data/slip-review", () => ({
  listSlipsToReviewFor: () => listSlipsToReviewFor(),
  getSlipDecisionFor: (...args: unknown[]) => getSlipDecisionFor(...args),
}));
const confirmSlipAction = vi.fn<(...args: unknown[]) => Promise<ActionResult>>(async () => ({ ok: true, data: undefined }));
const rejectSlipAction = vi.fn<(...args: unknown[]) => Promise<ActionResult>>(async () => ({ ok: true, data: undefined }));
vi.mock("./actions", () => ({ confirmSlipAction, rejectSlipAction }));
const listPendingAdvancesFor = vi.fn(async (): Promise<PendingAdvance[] | null> => null);
const getAdvanceFor = vi.fn<(...args: unknown[]) => Promise<AdvanceView | null>>(async () => null);
vi.mock("@/server/data/advances", () => ({
  listPendingAdvancesFor: () => listPendingAdvancesFor(),
  getAdvanceFor: (...args: unknown[]) => getAdvanceFor(...args),
}));
// The page binds tripId, the Advance, its version and "queue": they arrive first.
const approveAdvanceAction = vi.fn<(...args: unknown[]) => Promise<ActionResult>>(async () => ({ ok: true, data: undefined }));
const rejectAdvanceAction = vi.fn<(...args: unknown[]) => Promise<ActionResult>>(async () => ({ ok: true, data: undefined }));
vi.mock("../advances/actions", () => ({ approveAdvanceAction, rejectAdvanceAction }));
const loadCelebrationShare = vi.fn<(...args: unknown[]) => Promise<CelebrationToShareView | null>>(async () => null);
vi.mock("../_components/load-celebration-share", () => ({ loadCelebrationShare: (...args: unknown[]) => loadCelebrationShare(...args) }));
vi.mock("@/lib/liff", () => ({ canShareToLine: async () => false, shareToLine: vi.fn() }));

// The bank tick is a Radix checkbox, which measures itself.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// The real sheets in place of the lazy ones, so the page renders them at once here (SUC-107).
vi.mock("./_components/approval-sheets", async () => ({
  PreloadSheets: () => null,
  RejectAdvanceSheet: (await import("../advances/_components/reject-advance-sheet")).RejectAdvanceSheet,
  ConfirmSlipSheet: (await import("./_components/confirm-slip-sheet")).ConfirmSlipSheet,
  RejectSlipSheet: (await import("./_components/reject-slip-sheet")).RejectSlipSheet,
}));

const { default: ApprovalsPage } = await import("./page");

const props = (query: Record<string, string> = {}) =>
  ({ params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve(query) }) as PageProps<"/trips/[tripId]/approvals">;

const slip = (overrides: Partial<SlipToReview> = {}): SlipToReview => ({
  slipId: "s1",
  memberName: "นุ่น",
  collection: { id: "c1", number: 1, name: null },
  owedSatang: 1_000_000,
  sentAt: "2026-12-03T07:32:00.000Z",
  imageSrc: "/api/trips/t1/slips/s1/image",
  isUnchecked: false,
  holderChanged: false,
  needsBankCheck: false,
  isForEarlierHolder: false,
  isFromRemovedMember: false,
  settlingBlocked: false,
  ...overrides,
});
const pendingAdvance = (overrides: Partial<PendingAdvance> = {}): PendingAdvance => ({
  expenseId: "x1",
  title: "ค่าน้ำแข็ง",
  satang: 50_000,
  spentOn: "2026-12-03",
  category: { categoryId: "drinks", name: "เครื่องดื่ม" },
  paidBy: { memberId: "m3", displayName: "บีม" },
  recordedAt: "2026-12-03T07:32:00.000Z",
  shareCount: 2,
  chargedToAll: false,
  canDecide: true,
  hasReceiptOrWaiver: true,
  shares: [
    { memberId: "m1", satang: 25_000 },
    { memberId: "m3", satang: 25_000 },
  ],
  receipt: { imageSrc: "/api/trips/t1/expenses/x1/receipt" },
  receiptWaived: false,
  version: "0123456789abcdef",
  ...overrides,
});
const queue = (slips: SlipToReview[], isHolderChanging = false): Queue => ({ slips, isHolderChanging, holderName: "แพร" });
const text = () => document.body.textContent ?? "";

afterEach(() => {
  sessionLocale = undefined;
  cleanup();
  vi.clearAllMocks();
});

describe("Approvals page (S14)", () => {
  it("sends anyone but the Money holder to the Trip home", async () => {
    await expect(ApprovalsPage(props())).rejects.toThrow("/trips/t1");
  });

  it("is all clear when nothing waits", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([]));
    render(await ApprovalsPage(props()));
    expect(screen.getByRole("heading", { name: "ไม่มีรายการรออนุมัติ" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "กลับหน้าทริป" }).getAttribute("href")).toBe("/trips/t1");
  });

  it("shows each Slip with what is owed, what was checked, and the two actions", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip()]));
    render(await ApprovalsPage(props()));
    expect(screen.getByRole("heading", { name: "สลิปที่ต้องตรวจ (1)" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "สลิปของนุ่น" }).getAttribute("src")).toBe("/api/trips/t1/slips/s1/image");
    expect(text()).toContain("฿10,000");
    expect(text()).toContain("QR นี้ยังไม่เคยใช้");
    expect(screen.getByRole("link", { name: "ได้รับเงินแล้ว" }).getAttribute("href")).toBe("/trips/t1/approvals?confirm=s1");
    expect(screen.getByRole("link", { name: "ไม่ผ่าน" }).getAttribute("href")).toBe("/trips/t1/approvals?reject=s1");
  });

  it("warns on an unreadable QR and on a holder change; a Slip for an earlier holder can only be rejected", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(
      queue([
        slip({ isUnchecked: true, holderChanged: true, needsBankCheck: true }),
        slip({ slipId: "s2", memberName: "กาย", isForEarlierHolder: true }),
      ]),
    );
    render(await ApprovalsPage(props()));
    expect(text()).toContain("อ่าน QR ไม่ได้");
    expect(text()).toContain("เปลี่ยนคนถือเงินหลังเปิดรอบนี้");
    expect(text()).toContain("ส่งถึงคนถือเงินคนก่อน");
    expect(screen.getAllByRole("link", { name: "ได้รับเงินแล้ว" })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "ไม่ผ่าน" })).toHaveLength(2);
  });

  it("offers no actions while a new Money holder is asked", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip()], true));
    render(await ApprovalsPage(props({ confirm: "s1" })));
    expect(text()).toContain("รอคนถือเงินคนใหม่ตอบรับก่อน");
    expect(screen.queryByRole("link", { name: "ได้รับเงินแล้ว" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("confirm sheet: starts at what is owed and says what the status will be", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip()]));
    render(await ApprovalsPage(props({ confirm: "s1" })));
    const amount = screen.getByLabelText("ได้รับ") as HTMLInputElement;
    expect(amount.value).toBe("10,000");
    expect(text()).toContain("ตรงกับที่ต้องจ่าย = จ่ายครบ");
    fireEvent.change(amount, { target: { value: "6000" } });
    expect(text()).toContain("จ่ายบางส่วน · นุ่นจะเหลือ ฿4,000");
    fireEvent.change(amount, { target: { value: "12000" } });
    expect(text()).toContain("เกิน ฿2,000 นับเข้ายอดของนุ่น");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("confirm sheet: a flagged Slip shows the bank tick and sends it", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip({ holderChanged: true, needsBankCheck: true })]));
    render(await ApprovalsPage(props({ confirm: "s1" })));
    const tick = screen.getByRole("checkbox", { name: "ฉันเจอเงินก้อนนี้ในแอปธนาคารของฉันแล้ว" });
    fireEvent.click(tick);
    fireEvent.click(screen.getByRole("button", { name: "ยืนยัน ฿10,000" }));
    await waitFor(() => expect(confirmSlipAction).toHaveBeenCalled());
    const formData = confirmSlipAction.mock.calls[0]!.at(-1) as FormData;
    expect(confirmSlipAction.mock.calls[0]!.slice(0, 2)).toEqual(["t1", "s1"]);
    expect(formData.get("checkedBank")).toBe("true");
    expect(formData.get("amount")).toBe("10,000");
  });

  it("confirm sheet: says why the tick is needed, one line per cause, and never a wrong one", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip({ isUnchecked: true, needsBankCheck: true })]));
    render(await ApprovalsPage(props({ confirm: "s1" })));
    expect(text()).toContain("อ่านสลิปนี้ไม่ได้ เลยเช็กไม่ได้ว่าสลิปนี้เคยใช้แล้วหรือยัง");
    expect(text()).toContain("หาเงินก้อนนี้ในแอปธนาคารของคุณให้เจอก่อนยืนยัน");
    expect(text()).not.toContain("เปลี่ยนคนถือเงินหลังเปิดเก็บ");
    expect(text()).not.toContain("ไม่ได้ผูกกับรอบเก็บเงินไหน");
    expect(text()).toContain("ถ้าโอนรวมของเพื่อนมาด้วย ยืนยันเฉพาะส่วนของนุ่น");
  });

  it("confirm sheet: the tick's error is tied to the checkbox", async () => {
    confirmSlipAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "checkedBank", code: "required" }] });
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip({ holderChanged: true, needsBankCheck: true })]));
    render(await ApprovalsPage(props({ confirm: "s1" })));
    fireEvent.click(screen.getByRole("button", { name: "ยืนยัน ฿10,000" }));
    const tick = await screen.findByRole("checkbox", { description: "ติ๊กก่อนว่าเจอเงินก้อนนี้ในแอปธนาคารแล้ว" });
    expect(tick.getAttribute("aria-invalid")).toBe("true");
  });

  it("confirm sheet: a Slip with no Collection starts empty and goes to the Balance", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip({ collection: null, owedSatang: 0, needsBankCheck: true })]));
    render(await ApprovalsPage(props({ confirm: "s1" })));
    const amount = screen.getByLabelText("ได้รับ") as HTMLInputElement;
    expect(amount.value).toBe("");
    fireEvent.change(amount, { target: { value: "1500" } });
    expect(text()).toContain("นับเข้ายอดของนุ่นทั้งหมด");
    expect(screen.getByRole("checkbox")).toBeTruthy();
  });

  it("reject sheet: a quick pick fills an editable sentence and the preview", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip()]));
    render(await ApprovalsPage(props({ reject: "s1" })));
    fireEvent.click(screen.getByRole("button", { name: "โอนผิดบัญชี" }));
    const field = screen.getByLabelText("เหตุผล (ต้องใส่)") as HTMLTextAreaElement;
    expect(field.value).toBe("ชื่อบัญชีคนรับในสลิปไม่ใช่แพร เช็กว่าโอนถูกบัญชีแล้วส่งสลิปใหม่ได้เลย");
    expect(text()).toContain("นุ่นจะเห็นแบบนี้");
    fireEvent.click(screen.getByRole("button", { name: "ไม่ผ่าน ส่งเหตุผล" }));
    await waitFor(() => expect(rejectSlipAction).toHaveBeenCalled());
    expect((rejectSlipAction.mock.calls[0]!.at(-1) as FormData).get("reason")).toBe(field.value);
  });

  it("reject sheet: shows the server's reason error", async () => {
    rejectSlipAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "reason", code: "required" }] });
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip()]));
    render(await ApprovalsPage(props({ reject: "s1" })));
    fireEvent.click(screen.getByRole("button", { name: "ไม่ผ่าน ส่งเหตุผล" }));
    expect(await screen.findByText("ใส่เหตุผลก่อน จะได้รู้ว่าต้องแก้อะไร")).toBeTruthy();
  });

  it("reject sheet: ยกเลิก goes back to the queue, like closing the sheet", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip()]));
    render(await ApprovalsPage(props({ reject: "s1" })));
    expect(screen.getByRole("link", { name: "ยกเลิก" }).getAttribute("href")).toBe("/trips/t1/approvals");
  });

  describe("Advances waiting (SUC-22)", () => {
    it("lets the Trip creator in for Advances alone, and lists only those the viewer may decide", async () => {
      // The Trip creator who isn't the Money holder: no Slip queue.
      listPendingAdvancesFor.mockResolvedValueOnce([
        pendingAdvance(),
        pendingAdvance({ expenseId: "x2", title: "ของฉันเอง", canDecide: false, paidBy: { memberId: "m1", displayName: "ต้น", isViewer: true } }),
      ]);
      render(await ApprovalsPage(props()));
      expect(screen.getByRole("heading", { name: "สำรองจ่ายรออนุมัติ (1)" })).toBeTruthy();
      expect(screen.getByRole("link", { name: "ค่าน้ำแข็ง" }).getAttribute("href")).toBe("/trips/t1/advances/x1?from=approvals");
      expect(text()).toContain("หาร 2 คน");
      expect(text()).not.toContain("ของฉันเอง");
      expect(screen.queryByRole("heading", { name: "ไม่มีรายการรออนุมัติ" })).toBeNull();
    });

    it("is all clear when only the viewer's own Advance waits", async () => {
      listPendingAdvancesFor.mockResolvedValueOnce([pendingAdvance({ canDecide: false })]);
      render(await ApprovalsPage(props()));
      expect(screen.getByRole("heading", { name: "ไม่มีรายการรออนุมัติ" })).toBeTruthy();
    });

    it("binds the version into approve and reject", async () => {
      listSlipsToReviewFor.mockResolvedValueOnce(queue([]));
      listPendingAdvancesFor.mockResolvedValueOnce([pendingAdvance()]);
      render(await ApprovalsPage(props()));
      expect(screen.getByRole("link", { name: "ไม่อนุมัติ" }).getAttribute("href")).toBe("/trips/t1/approvals?rejectAdvance=x1");
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "อนุมัติ" }));
      });
      expect(approveAdvanceAction.mock.calls[0]!.slice(0, 4)).toEqual(["t1", "x1", "0123456789abcdef", "queue"]);
      cleanup();

      listSlipsToReviewFor.mockResolvedValueOnce(queue([]));
      listPendingAdvancesFor.mockResolvedValueOnce([pendingAdvance()]);
      render(await ApprovalsPage(props({ rejectAdvance: "x1" })));
      fireEvent.change(screen.getByRole("textbox", { name: /เหตุผล/ }), { target: { value: "ยอดผิด" } });
      await act(async () => {
        fireEvent.submit(screen.getByRole("dialog").querySelector("form")!);
      });
      expect(rejectAdvanceAction.mock.calls[0]!.slice(0, 4)).toEqual(["t1", "x1", "0123456789abcdef", "queue"]);
    });

    it("shows the changed notice when the Advance moved on after the card was read", async () => {
      listPendingAdvancesFor.mockResolvedValueOnce([pendingAdvance()]);
      approveAdvanceAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "version", code: "changed" }] });
      render(await ApprovalsPage(props()));
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "อนุมัติ" }));
      });
      expect(screen.getByText("มีคนเปลี่ยนสำรองจ่ายนี้ก่อนคุณ")).toBeTruthy();
    });

    it("says what approving needs when there is neither a Receipt nor a waiver", async () => {
      listPendingAdvancesFor.mockResolvedValueOnce([pendingAdvance({ receipt: null, hasReceiptOrWaiver: false })]);
      render(await ApprovalsPage(props()));
      expect(screen.queryByRole("button", { name: "อนุมัติ" })).toBeNull();
      expect(text()).toContain("อนุมัติได้เมื่อมีรูปใบเสร็จ หรือยกเว้นใบเสร็จแล้ว");
    });

    it("names the payer and the amount in the toast, only when that Advance really was approved", async () => {
      const decided = (status: "approved" | "pending") =>
        ({ advance: { paidBy: { memberId: "m3", displayName: "บีม" }, satang: 50_000, status } }) as unknown as AdvanceView;
      listPendingAdvancesFor.mockResolvedValueOnce([]);
      getAdvanceFor.mockResolvedValueOnce(decided("approved"));
      render(await ApprovalsPage(props({ approvedAdvance: "x1" })));
      expect(getAdvanceFor).toHaveBeenCalledWith({}, "t1", "x1");
      await act(() => new Promise((resolve) => setTimeout(resolve, TOAST_ANNOUNCE_DELAY + 50)));
      expect(screen.getByRole("status").textContent).toBe("อนุมัติแล้ว กองกลางติดเงินบีม ฿500");
      cleanup();

      listPendingAdvancesFor.mockResolvedValueOnce([]);
      getAdvanceFor.mockResolvedValueOnce(decided("pending"));
      render(await ApprovalsPage(props({ approvedAdvance: "x1" })));
      await act(() => new Promise((resolve) => setTimeout(resolve, TOAST_ANNOUNCE_DELAY + 50)));
      expect(screen.queryByRole("status")?.textContent ?? "").toBe("");
    });
  });

  describe("the toast after deciding", () => {
    const confirmed = (overrides: Partial<Extract<SlipDecision, { status: "confirmed" }>> = {}): SlipDecision => ({
      status: "confirmed",
      memberName: "นุ่น",
      amountSatang: 1_000_000,
      hasCollection: true,
      leftSatang: 0,
      extraSatang: 0,
      ...overrides,
    });
    /** The toast's words, once the live region has had time to show them (TOAST_ANNOUNCE_DELAY). */
    const toast = async () => {
      await act(() => new Promise((resolve) => setTimeout(resolve, TOAST_ANNOUNCE_DELAY + 50)));
      return screen.queryByRole("status")?.textContent ?? "";
    };

    it("after confirm: reads the Slip back and names the Member and the amount", async () => {
      listSlipsToReviewFor.mockResolvedValueOnce(queue([]));
      getSlipDecisionFor.mockResolvedValueOnce(confirmed());
      render(await ApprovalsPage(props({ confirmed: "s1" })));
      expect(getSlipDecisionFor).toHaveBeenCalledWith({}, "t1", "s1");
      expect(await toast()).toBe("ยืนยันแล้ว นุ่นจ่าย ฿10,000");
    });

    it("after confirm: says what is left, what is extra, or that it went to the Balance", async () => {
      for (const [decision, line] of [
        [confirmed({ amountSatang: 600_000, leftSatang: 400_000 }), "ยืนยันแล้ว นุ่นจ่าย ฿6,000 เหลือ ฿4,000"],
        [confirmed({ amountSatang: 1_200_000, extraSatang: 200_000 }), "ยืนยันแล้ว นุ่นจ่าย ฿12,000 เกิน ฿2,000"],
        [confirmed({ amountSatang: 150_000, hasCollection: false }), "ยืนยันแล้ว ฿1,500 นับเข้ายอดของนุ่น"],
      ] as const) {
        listSlipsToReviewFor.mockResolvedValueOnce(queue([]));
        getSlipDecisionFor.mockResolvedValueOnce(decision);
        render(await ApprovalsPage(props({ confirmed: "s1" })));
        expect(await toast()).toBe(line);
        cleanup();
      }
    });

    it("after confirm: offers the celebration card to share when the bot couldn't push it (SUC-45)", async () => {
      listSlipsToReviewFor.mockResolvedValueOnce(queue([])).mockResolvedValueOnce(queue([]));
      getSlipDecisionFor.mockResolvedValueOnce(confirmed()).mockResolvedValueOnce(confirmed());
      render(await ApprovalsPage(props({ confirmed: "s1", payment: "p1" })));
      expect(loadCelebrationShare).toHaveBeenCalledWith({}, "t1", "p1");
      expect(screen.queryByRole("link", { name: "แชร์ในกลุ่ม" })).toBeNull();
      cleanup();

      loadCelebrationShare.mockResolvedValueOnce({ title: "เก็บเงินรอบที่ 1 ครบแล้ว", messages: [{ type: "text", text: "ครบแล้ว" }], fallbackUrl: "https://line.me/R/share?text=x" });
      render(await ApprovalsPage(props({ confirmed: "s1", payment: "p1" })));
      expect(screen.getByRole("heading", { name: "เก็บเงินรอบที่ 1 ครบแล้ว" })).toBeTruthy();
      expect(screen.getByRole("link", { name: "แชร์ในกลุ่ม" }).getAttribute("href")).toBe("https://line.me/R/share?text=x");
    });

    it("after reject: names the Member only", async () => {
      listSlipsToReviewFor.mockResolvedValueOnce(queue([]));
      getSlipDecisionFor.mockResolvedValueOnce({ status: "rejected", memberName: "นุ่น" });
      render(await ApprovalsPage(props({ rejected: "s1" })));
      expect(await toast()).toBe("ส่งเหตุผลให้นุ่นแล้ว");
    });

    it("never trusts the query: no toast unless that Slip really is in that state", async () => {
      for (const [query, decision] of [
        [{ confirmed: "s1" }, { status: "rejected", memberName: "นุ่น" }],
        [{ rejected: "s1" }, confirmed()],
        [{ confirmed: "s1" }, null],
      ] as const) {
        listSlipsToReviewFor.mockResolvedValueOnce(queue([]));
        getSlipDecisionFor.mockResolvedValueOnce(decision);
        render(await ApprovalsPage(props(query)));
        expect(await toast()).toBe("");
        cleanup();
      }
    });

    it("asks nothing when there is no toast query, and nobody but the Money holder gets that far", async () => {
      listSlipsToReviewFor.mockResolvedValueOnce(queue([]));
      render(await ApprovalsPage(props()));
      expect(getSlipDecisionFor).not.toHaveBeenCalled();
      await expect(ApprovalsPage(props({ confirmed: "s1" }))).rejects.toThrow("/trips/t1");
      expect(getSlipDecisionFor).not.toHaveBeenCalled();
    });
  });
});

describe("in an English session (SUC-100)", () => {
  // Thai letters and marks except the baht sign.
  const THAI = new RegExp(`[${String.fromCharCode(0x0e01)}-${String.fromCharCode(0x0e3e)}${String.fromCharCode(0x0e40)}-${String.fromCharCode(0x0e7f)}]`);
  const english = async (query: Record<string, string> = {}) => {
    sessionLocale = "en";
    const page = await ApprovalsPage(props(query));
    render(<StringsProvider locale="en" strings={locales.en}>{page}</StringsProvider>);
  };
  const heard = () =>
    [text(), ...[...document.querySelectorAll("[alt], [aria-label]")].map((e) => `${e.getAttribute("alt")} ${e.getAttribute("aria-label")}`)].join(" ");

  it("the Slip card and the Advance Receipt picture are English", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip({ memberName: "Noon" })]));
    listPendingAdvancesFor.mockResolvedValueOnce([pendingAdvance({ title: "Ice", category: { categoryId: "drinks", name: "Drinks" }, paidBy: { memberId: "m3", displayName: "Beam" } })]);
    await english();
    expect(screen.getByRole("img", { name: "Noon's Slip" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Money received" })).toBeTruthy();
    // The Receipt thumbnail's alt text is read in the full-screen viewer it opens.
    fireEvent.click(screen.getByRole("button", { name: locales.en.receipts.field.view }));
    expect(await screen.findByRole("img", { name: "Receipt photo for Ice" })).toBeTruthy();
    expect(THAI.test(heard())).toBe(false);
  });

  it("the confirm and reject Slip sheets are English", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip({ memberName: "Noon" })]));
    await english({ confirm: "s1" });
    expect(screen.getByRole("dialog", { name: "Confirm the amount received" })).toBeTruthy();
    cleanup();
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip({ memberName: "Noon" })]));
    await english({ reject: "s1" });
    expect(screen.getByRole("dialog", { name: "Slip didn't pass" })).toBeTruthy();
  });

  it("the banner about a new Money holder is English", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip({ memberName: "Noon" })], true));
    await english();
    expect(text()).toContain(locales.en.approvals.holderChangingTitle);
    expect(THAI.test(heard())).toBe(false);
  });

  it("the one-time toast is English", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([]));
    getSlipDecisionFor.mockResolvedValueOnce({ status: "rejected", memberName: "Noon" });
    await english({ rejected: "s1" });
    await act(() => new Promise((resolve) => setTimeout(resolve, TOAST_ANNOUNCE_DELAY + 50)));
    expect(screen.getByRole("status").textContent).toBe("Reason sent to Noon");
  });
});

describe("the Thai session is unchanged (SUC-100)", () => {
  it("the banner about a new Money holder is Thai", async () => {
    listSlipsToReviewFor.mockResolvedValueOnce(queue([slip()], true));
    render(await ApprovalsPage(props()));
    expect(text()).toContain("รอคนถือเงินคนใหม่ตอบรับก่อน");
  });
});
