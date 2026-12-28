// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CollectionMemberView, CollectionView } from "@/server/data/collections";
import { getStrings } from "@/strings";
import type { CelebrationToShareView } from "../../_components/load-celebration-share";

class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/server/auth/session", () => ({ requireActor: vi.fn(async () => ({ userId: "U1", name: "แพร" })) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
vi.mock("@/server/app-url", () => ({ appUrl: (path: string) => `https://app.test${path}` }));
vi.mock("../actions", () => ({ recordPaymentAction: vi.fn(), updateCollectionAction: vi.fn(), deleteCollectionAction: vi.fn(), lowerCollectionAmountAction: vi.fn() }));
vi.mock("@/lib/liff", () => ({ canShareToLine: async () => false, shareToLine: vi.fn() }));
const loadCelebrationShare = vi.fn<(...args: unknown[]) => Promise<CelebrationToShareView | null>>(async () => null);
vi.mock("../../_components/load-celebration-share", () => ({ loadCelebrationShare: (...args: unknown[]) => loadCelebrationShare(...args) }));
const getCollectionFor = vi.fn(async (): Promise<CollectionView | null> => null);
vi.mock("@/server/data/collections", () => ({ getCollectionFor: () => getCollectionFor() }));
const listConfirmedSlipsFor = vi.fn<() => Promise<{ paymentId: string; memberId: string; collectionId: string | null; imageSrc: string }[]>>(async () => []);
vi.mock("@/server/data/confirmed-slips", () => ({ listConfirmedSlipsFor: () => listConfirmedSlipsFor() }));
const accountChanged = vi.fn(async (): Promise<{ holderName: string; changedOn: string; bank?: boolean } | null> => null);
vi.mock("@/server/data/pool-wallets", () => ({ getAccountChangedNotice: () => accountChanged(), getReceivingAccountStatusFor: async () => ({ waiting: null, recent: null }), getWaitingReceivingAccountFor: async () => null }));
const acceptsSlips = vi.fn(async () => true);
vi.mock("@/server/data/settlement", () => ({ acceptsSlips: () => acceptsSlips() }));
const tripState = { closed: false, archived: false, isCreator: false };
vi.mock("@/server/data/trips", () => ({
  getTripFor: async () => ({
    id: "t1",
    name: "ญี่ปุ่น",
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    ...tripState,
  }),
}));

// Radix radio groups (the method choice) measure themselves; jsdom has no ResizeObserver.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

// The real sheets in place of the lazy ones, so the page renders them at once here (SUC-107).
vi.mock("./_components/collection-sheets", async () => ({
  PreloadSheets: () => null,
  DeleteCollectionSheet: (await import("./_components/delete-collection-sheet")).DeleteCollectionSheet,
  EditCollectionSheet: (await import("./_components/edit-collection-sheet")).EditCollectionSheet,
  LowerCollectionSheet: (await import("./_components/lower-collection-sheet")).LowerCollectionSheet,
  RecordPaymentSheet: (await import("./_components/record-payment-sheet")).RecordPaymentSheet,
}));

const { default: CollectionPage } = await import("./page");
const t = getStrings().collections;

const row = (overrides: Partial<CollectionMemberView>): CollectionMemberView => ({
  memberId: "m",
  displayName: "x",
  status: "unpaid",
  owedSatang: 1000000,
  paidSatang: 0,
  remainingSatang: 1000000,
  isViewer: false,
  isMoneyHolder: false,
  ...overrides,
});

const view = (overrides: Partial<CollectionView> = {}): CollectionView => ({
  id: "c1",
  number: 1,
  name: null,
  dueDate: "2027-01-15",
  isOverdue: false,
  amountSatang: 1000000,
  totals: { totalSatang: 2000000, collectedSatang: 0, memberCount: 2, paidCount: 0 },
  members: [row({ memberId: "m1", displayName: "แพร", isViewer: true, isMoneyHolder: true }), row({ memberId: "m2", displayName: "กาย" })],
  canManage: true,
  canDelete: true,
  isHolderChangePending: false,
  holderName: "แพร",
  ...overrides,
});

const props = (query: Record<string, string> = {}) =>
  ({
    params: Promise.resolve({ tripId: "t1", collectionId: "c1" }),
    searchParams: Promise.resolve(query),
  }) as PageProps<"/trips/[tripId]/collections/[collectionId]">;

afterEach(() => {
  cleanup();
  tripState.closed = false;
  tripState.archived = false;
  tripState.isCreator = false;
});

describe("Collection page (S08)", () => {
  it("is not found for anyone who isn't a Member", async () => {
    await expect(CollectionPage(props())).rejects.toBeInstanceOf(NotFound);
  });

  it("puts the eye on the paid Member whose Slip of this Collection the viewer may open (SUC-117)", async () => {
    getCollectionFor.mockResolvedValueOnce(
      view({
        members: [
          row({ memberId: "m1", displayName: "แพร", status: "paid", isViewer: true, isMoneyHolder: true }),
          row({ memberId: "m2", displayName: "กาย", status: "paid", paidVia: "slip" }),
        ],
      }),
    );
    const slip = (paymentId: string, memberId: string, collectionId: string | null) => ({ paymentId, memberId, collectionId, imageSrc: `/api/trips/t1/slips/${paymentId}/image` });
    // แพร's Slip is of another Collection, and one was sent with none.
    listConfirmedSlipsFor.mockResolvedValueOnce([slip("p1", "m2", "c1"), slip("p2", "m1", "c2"), slip("p3", "m1", null)]);
    render(await CollectionPage(props()));
    expect(screen.getAllByRole("button", { name: /^ดูสลิปของ/ }).map((b) => b.getAttribute("aria-label"))).toEqual(["ดูสลิปของกาย"]);
  });

  it("offers the Money holder the share prompt after creating, with the pay link and no Balance", async () => {
    getCollectionFor.mockResolvedValueOnce(view());
    render(await CollectionPage(props({ created: "1" })));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("เก็บเงินรอบที่ 1");
    const share = screen.getByRole("link", { name: t.share.button }) as HTMLAnchorElement;
    const text = new URL(share.href).searchParams.get("text")!;
    expect(text).toContain("https://app.test/trips/t1/collections/c1/pay");
    // SUC-77: the text lands in a LINE group, so it carries no amount.
    expect(text).not.toMatch(/฿|10,000/);
  });

  it("gives a plain Member no share, no record buttons, and their own pay button", async () => {
    getCollectionFor.mockResolvedValueOnce(
      view({ canManage: false, members: [row({ memberId: "m2", displayName: "กาย", isViewer: true, remainingSatang: 400000, status: "partial" })] }),
    );
    render(await CollectionPage(props({ created: "1", member: "m2" })));
    expect(screen.queryByRole("link", { name: t.share.button })).toBeNull();
    expect(screen.queryByText(t.detail.record)).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    const pay = screen.getByRole("link", { name: "จ่าย ฿4,000" });
    expect(pay.getAttribute("href")).toBe("/trips/t1/collections/c1/pay");
    // Pinned to the bottom of the screen (B-8).
    expect(pay.parentElement?.className).toContain("sticky");
  });

  it("tells someone who still has to pay that the Money holder changed the account lately (SUC-48)", async () => {
    getCollectionFor.mockResolvedValueOnce(
      view({ canManage: false, members: [row({ memberId: "m2", displayName: "กาย", isViewer: true, remainingSatang: 400000, status: "partial" })] }),
    );
    accountChanged.mockResolvedValueOnce({ holderName: "แพร", changedOn: "2027-01-10" });
    render(await CollectionPage(props()));
    expect(screen.getByText(/แพรเปลี่ยนบัญชีรับเงินเมื่อ/)).toBeTruthy();
  });

  it("says 'the account', not 'the QR', when the Trip account is a bank account", async () => {
    getCollectionFor.mockResolvedValueOnce(
      view({ canManage: false, members: [row({ memberId: "m2", displayName: "กาย", isViewer: true, remainingSatang: 400000, status: "partial" })] }),
    );
    accountChanged.mockResolvedValueOnce({ holderName: "แพร", changedOn: "2027-01-10", bank: true });
    render(await CollectionPage(props()));
    expect(screen.getByText(getStrings().receivingAccount.notice.bodyBank)).toBeTruthy();
    expect(screen.queryByText(getStrings().receivingAccount.notice.body)).toBeNull();
  });

  it("puts the Pool hero on the Trip's own colour (no wrapper sets it on this page)", async () => {
    getCollectionFor.mockResolvedValueOnce(view());
    const { container } = render(await CollectionPage(props()));
    const hero = container.querySelector<HTMLElement>(".tp-on-trip")!;
    expect(hero.style.getPropertyValue("--bg")).not.toBe("");
  });

  it("says how many days a Collection is overdue", async () => {
    getCollectionFor.mockResolvedValueOnce(view({ isOverdue: true, dueDate: "2000-01-01" }));
    render(await CollectionPage(props()));
    expect(screen.getByText(/^เลยกำหนดแล้ว \d+ วัน$/)).toBeTruthy();
  });

  it.each(["closed", "archived"] as const)("hides the pay button on a %s Trip and says why (SUC-56)", async (ended) => {
    tripState[ended] = true;
    getCollectionFor.mockResolvedValueOnce(
      view({ canManage: false, members: [row({ memberId: "m2", displayName: "กาย", isViewer: true, remainingSatang: 400000, status: "partial" })] }),
    );
    render(await CollectionPage(props()));
    expect(screen.queryByRole("link", { name: "จ่าย ฿4,000" })).toBeNull();
    expect(document.querySelector('a[href$="/pay"]')).toBeNull();
    expect(screen.getByText(t.detail.tripEndedNoPay)).toBeTruthy();
  });

  it("says nothing about paying on a Closed Trip when the Member owes nothing", async () => {
    tripState.closed = true;
    getCollectionFor.mockResolvedValueOnce(
      view({ canManage: false, members: [row({ memberId: "m2", displayName: "กาย", isViewer: true, remainingSatang: 0, status: "paid" })] }),
    );
    render(await CollectionPage(props()));
    expect(screen.queryByText(t.detail.tripEndedNoPay)).toBeNull();
  });

  it.each(["partial", "waiting"] as const)("gives a Left member (SUC-26) who is %s no pay or Slip action", async (status) => {
    getCollectionFor.mockResolvedValueOnce(
      view({ canManage: false, members: [row({ memberId: "m2", displayName: "กาย", isViewer: true, isLeft: true, remainingSatang: 400000, status })] }),
    );
    render(await CollectionPage(props()));
    expect(screen.queryByRole("link", { name: "จ่าย ฿4,000" })).toBeNull();
    expect(screen.queryByRole("link", { name: t.detail.viewSlip })).toBeNull();
  });

  it("pins a pay note for a Left member who still owes, in place of the pay button: plain text, no account notice", async () => {
    const leftRow = (overrides: Partial<CollectionMemberView>) =>
      row({ memberId: "m2", displayName: "กาย", isViewer: true, isLeft: true, remainingSatang: 400000, status: "partial", ...overrides });
    accountChanged.mockResolvedValue({ holderName: "แพร", changedOn: "2027-01-10" });
    getCollectionFor.mockResolvedValueOnce(view({ canManage: false, members: [leftRow({})] }));
    render(await CollectionPage(props()));
    const note = screen.getByText("จ่ายให้แพรโดยตรง แล้วแพรจะบันทึกให้");
    expect(note.closest("a, button")).toBeNull();
    expect(note.parentElement?.className).toContain("sticky");
    expect(screen.queryByText(/แพรเปลี่ยนบัญชีรับเงินเมื่อ/)).toBeNull();
    accountChanged.mockReset();
    accountChanged.mockResolvedValue(null);

    for (const shown of [
      view({ canManage: false, members: [leftRow({ status: "waiting" })] }),
      view({ canManage: false, members: [leftRow({ status: "paid", remainingSatang: 0 })] }),
      view({ canManage: false, holderName: null, members: [leftRow({})] }),
    ]) {
      cleanup();
      getCollectionFor.mockResolvedValueOnce(shown);
      render(await CollectionPage(props()));
      expect(screen.queryByText(/โดยตรง|\{name\}/)).toBeNull();
    }
  });

  it("links a Member whose Slip waits to it, with no pay button", async () => {
    getCollectionFor.mockResolvedValueOnce(
      view({ canManage: false, members: [row({ memberId: "m2", displayName: "กาย", isViewer: true, remainingSatang: 400000, status: "waiting" })] }),
    );
    render(await CollectionPage(props()));
    expect(screen.queryByRole("link", { name: "จ่าย ฿4,000" })).toBeNull();
    expect(screen.getByRole("link", { name: t.detail.viewSlip }).getAttribute("href")).toBe("/trips/t1/collections/c1/slip");
  });

  it.each(["unpaid", "partial", "paid", "exempt"] as const)("shows no Slip link to a Member who is %s", async (status) => {
    const remainingSatang = status === "paid" || status === "exempt" ? 0 : 400000;
    getCollectionFor.mockResolvedValueOnce(
      view({ canManage: false, members: [row({ memberId: "m2", displayName: "กาย", isViewer: true, remainingSatang, status })] }),
    );
    render(await CollectionPage(props()));
    expect(screen.queryByRole("link", { name: t.detail.viewSlip })).toBeNull();
  });

  it("opens the record sheet for a Member who still owes, starting at what is left", async () => {
    getCollectionFor.mockResolvedValueOnce(
      view({ members: [row({ memberId: "m2", displayName: "กาย", status: "partial", paidSatang: 500000, remainingSatang: 500000 })] }),
    );
    render(await CollectionPage(props({ member: "m2" })));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect((screen.getByLabelText(t.record.amountLabel) as HTMLInputElement).value).toBe("5,000");
  });

  it("says why nothing can be recorded while a new Money holder is asked", async () => {
    getCollectionFor.mockResolvedValueOnce(view({ isHolderChangePending: true }));
    render(await CollectionPage(props({ member: "m2" })));
    expect(screen.getByText(t.detail.holderPendingTitle)).toBeTruthy();
    expect(screen.queryByText(t.detail.record)).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says why nothing can be recorded once the Settlement has started, with no record buttons or sheet (SUC-56 M5)", async () => {
    getCollectionFor.mockResolvedValueOnce(view());
    acceptsSlips.mockResolvedValueOnce(false);
    render(await CollectionPage(props({ member: "m2" })));
    expect(screen.getByText(t.detail.settlingTitle)).toBeTruthy();
    expect(screen.getByText(t.detail.settlingBody)).toBeTruthy();
    expect(screen.queryByText(t.detail.record)).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says nothing about the Settlement to a plain Member", async () => {
    getCollectionFor.mockResolvedValueOnce(view({ canManage: false }));
    acceptsSlips.mockResolvedValueOnce(false);
    render(await CollectionPage(props()));
    expect(screen.queryByText(t.detail.settlingTitle)).toBeNull();
  });

  it("offers edit, and delete only while nothing is paid, to the Trip creator or Money holder", async () => {
    getCollectionFor.mockResolvedValueOnce(view());
    render(await CollectionPage(props()));
    expect(screen.getByRole("link", { name: new RegExp(t.detail.manage.edit) }).getAttribute("href")).toBe("/trips/t1/collections/c1?edit=1");
    expect(screen.getByRole("link", { name: new RegExp(t.detail.manage.delete) }).getAttribute("href")).toBe("/trips/t1/collections/c1?delete=1");
    cleanup();

    getCollectionFor.mockResolvedValueOnce(view({ canDelete: false }));
    render(await CollectionPage(props({ delete: "1" })));
    expect(screen.queryByRole("link", { name: new RegExp(t.detail.manage.delete) })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the edit and delete sheets from the query, for managers only", async () => {
    getCollectionFor.mockResolvedValueOnce(view());
    render(await CollectionPage(props({ edit: "1" })));
    expect(screen.getByRole("dialog")).toBeTruthy();
    cleanup();

    getCollectionFor.mockResolvedValueOnce(view());
    render(await CollectionPage(props({ delete: "1" })));
    expect(screen.getByRole("dialog")).toBeTruthy();
    cleanup();

    getCollectionFor.mockResolvedValueOnce(view({ canManage: false }));
    render(await CollectionPage(props({ edit: "1" })));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("link", { name: new RegExp(t.detail.manage.edit) })).toBeNull();
  });

  // SUC-106 (ADR 0011): only the Trip creator lowers, before the Settlement. The page decides from what it
  // already reads; the server checks again.
  describe("lower the amount (SUC-106)", () => {
    const lowerRow = () => screen.queryByRole("link", { name: new RegExp(t.detail.manage.lower) });

    it("shows the row to the Trip creator only, and it opens the sheet from ?lower=1", async () => {
      tripState.isCreator = true;
      getCollectionFor.mockResolvedValueOnce(view());
      render(await CollectionPage(props()));
      expect(lowerRow()?.getAttribute("href")).toBe("/trips/t1/collections/c1?lower=1");
      expect(screen.getByText(t.detail.manage.lowerSub)).toBeTruthy();
      cleanup();

      getCollectionFor.mockResolvedValueOnce(view());
      render(await CollectionPage(props({ lower: "1" })));
      expect(screen.getByRole("dialog")).toBeTruthy();
      expect(screen.getByRole("heading", { name: t.lower.title })).toBeTruthy();
    });

    it("shows no row and opens no sheet to a Money holder who is not the creator, or to a plain Member", async () => {
      for (const shown of [view(), view({ canManage: false })]) {
        getCollectionFor.mockResolvedValueOnce(shown);
        render(await CollectionPage(props({ lower: "1" })));
        expect(lowerRow()).toBeNull();
        expect(screen.queryByRole("dialog")).toBeNull();
        cleanup();
      }
    });

    it("shows no row once the Settlement has started, to a Left creator, or on a Closed Trip", async () => {
      tripState.isCreator = true;
      getCollectionFor.mockResolvedValueOnce(view());
      acceptsSlips.mockResolvedValueOnce(false);
      render(await CollectionPage(props({ lower: "1" })));
      expect(lowerRow()).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
      cleanup();

      getCollectionFor.mockResolvedValueOnce(view({ members: [row({ memberId: "m1", displayName: "แพร", isViewer: true, isLeft: true })] }));
      render(await CollectionPage(props({ lower: "1" })));
      expect(lowerRow()).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
      cleanup();

      // The data layer says a Closed Trip can't be managed.
      getCollectionFor.mockResolvedValueOnce(view({ canManage: false }));
      render(await CollectionPage(props({ lower: "1" })));
      expect(lowerRow()).toBeNull();
    });

    it("tells the edit sheet's viewer why amounts are not there: the creator, a holder who is not, and anyone once the Settlement started", async () => {
      tripState.isCreator = true;
      getCollectionFor.mockResolvedValueOnce(view());
      render(await CollectionPage(props({ edit: "1" })));
      expect(screen.getByText(t.edit.amountsFixed.creator)).toBeTruthy();
      cleanup();

      tripState.isCreator = false;
      getCollectionFor.mockResolvedValueOnce(view());
      render(await CollectionPage(props({ edit: "1" })));
      expect(screen.getByText(t.edit.amountsFixed.holder)).toBeTruthy();
      cleanup();

      for (const isCreator of [true, false]) {
        tripState.isCreator = isCreator;
        getCollectionFor.mockResolvedValueOnce(view());
        acceptsSlips.mockResolvedValueOnce(false);
        render(await CollectionPage(props({ edit: "1" })));
        expect(screen.getByText(t.edit.amountsFixed.settling)).toBeTruthy();
        cleanup();
      }
    });

    it("says what was lowered once, from the live amounts: for everyone, for one Member, and for one Member now at ฿0", async () => {
      tripState.isCreator = true;
      const members = [
        row({ memberId: "m1", displayName: "แพร", isViewer: true, owedSatang: 300000 }),
        row({ memberId: "m2", displayName: "กาย", owedSatang: 0, status: "exempt", remainingSatang: 0 }),
        row({ memberId: "m3", displayName: "บอม", owedSatang: 250000 }),
      ];
      getCollectionFor.mockResolvedValueOnce(view({ amountSatang: 300000, members }));
      render(await CollectionPage(props({ lowered: "all" })));
      expect(await screen.findByText("ลดเป็น ฿3,000 ต่อคนแล้ว")).toBeTruthy();
      cleanup();

      getCollectionFor.mockResolvedValueOnce(view({ members }));
      render(await CollectionPage(props({ lowered: "m3" })));
      expect(await screen.findByText("ลดจำนวนของบอมเป็น ฿2,500 แล้ว")).toBeTruthy();
      cleanup();

      getCollectionFor.mockResolvedValueOnce(view({ members }));
      render(await CollectionPage(props({ lowered: "m2" })));
      expect(await screen.findByText("กายไม่ต้องจ่ายรอบนี้แล้ว")).toBeTruthy();
      cleanup();

      // Not a Member of this Collection: no toast.
      getCollectionFor.mockResolvedValueOnce(view({ members }));
      render(await CollectionPage(props({ lowered: "someone-else" })));
      expect(document.body.textContent).not.toMatch(/ลดเป็น|ลดจำนวนของ|ไม่ต้องจ่ายรอบนี้แล้ว/);
    });
  });

  it("shows the saved toast once after recording, with the amount just recorded and what is left", async () => {
    getCollectionFor.mockResolvedValueOnce(
      view({
        members: [row({ memberId: "m2", displayName: "กาย", status: "partial", paidSatang: 500000, latestPaidSatang: 500000, remainingSatang: 500000 })],
      }),
    );
    render(await CollectionPage(props({ recorded: "m2" })));
    expect(await screen.findByText(/กาย/, { selector: "[role=status] *, [role=status]" })).toBeTruthy();
    expect(document.body.textContent).toContain("฿5,000");
  });

  it("after recording, offers the celebration card to share when the bot couldn't push it (SUC-45)", async () => {
    const recordedView = () =>
      view({ members: [row({ memberId: "m2", displayName: "กาย", status: "paid", paidSatang: 1000000, latestPaidSatang: 1000000 })] });
    getCollectionFor.mockResolvedValueOnce(recordedView());
    render(await CollectionPage(props({ recorded: "m2", payment: "p1" })));
    expect(loadCelebrationShare).toHaveBeenLastCalledWith({}, "t1", "p1");
    expect(screen.queryByRole("heading", { name: "เก็บเงินรอบที่ 1 ครบแล้ว" })).toBeNull();
    cleanup();

    getCollectionFor.mockResolvedValueOnce(recordedView());
    loadCelebrationShare.mockResolvedValueOnce({ title: "เก็บเงินรอบที่ 1 ครบแล้ว", messages: [{ type: "text", text: "ครบแล้ว" }], fallbackUrl: "https://line.me/R/share?text=x" });
    render(await CollectionPage(props({ recorded: "m2", payment: "p1" })));
    expect(screen.getByRole("heading", { name: "เก็บเงินรอบที่ 1 ครบแล้ว" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "แชร์ในกลุ่ม" }).map((a) => a.getAttribute("href"))).toContain("https://line.me/R/share?text=x");
  });
});
