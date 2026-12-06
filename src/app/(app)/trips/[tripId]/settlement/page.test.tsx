// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Satang } from "@/domain/money";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import { formatThaiDate } from "@/domain/thai-date";
import type { SettlementTransferView, SettlementView, TryAgain } from "@/server/data/settlement";
import { format, getStrings } from "@/strings";

class NotFound extends Error {}
class Redirect extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  redirect: (url: string) => {
    throw new Redirect(url);
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/server/auth/session", () => ({ requireActor: vi.fn(async () => ({ userId: "U1", name: "ต้น" })) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({ db: {} }) }));
vi.mock("@/server/app-url", () => ({ appUrl: (path: string) => `https://trippuan.example${path}` }));
const canShareToLine = vi.fn(async () => false);
const shareToLine = vi.fn<(messages: unknown) => Promise<string>>(async () => "sent");
vi.mock("@/lib/liff", () => ({ canShareToLine: () => canShareToLine(), shareToLine: (messages: unknown) => shareToLine(messages) }));
vi.mock("@/server/data/trips", () => ({ getTripFor: async () => ({ name: "เชียงใหม่", look: { code: "CNX", theme: { kind: "preset", id: "tomato" }, sticker: "sun" } }) }));
const revealAction = vi.fn();
vi.mock("./actions", () => ({
  markTransferSentAction: vi.fn(),
  receiveTransferAction: vi.fn(),
  startSettlementAction: vi.fn(),
  undoTransferSentAction: vi.fn(),
  revealPayeeAccountAction: (...args: unknown[]) => revealAction(...args),
}));
const accountChanged = vi.fn(async (): Promise<{ holderName: string; changedOn: string } | null> => null);
vi.mock("@/server/data/pool-wallets", () => ({ getAccountChangedNotice: () => accountChanged() }));
const isClosedTripFor = vi.fn(async () => false);
vi.mock("@/server/data/pool-expenses", () => ({ isClosedTripFor: () => isClosedTripFor() }));
const payeeAccountChanged = vi.fn<(tripId: string, payeeMemberId: string) => Promise<{ holderName: string; changedOn: string } | null>>(async () => null);
type PayeeMethod = Awaited<ReturnType<typeof import("@/server/data/account-promptpay").payeeReceivingMethodOf>>;
const payeeMethod = vi.fn<(tripId: string, payeeMemberId: string) => Promise<PayeeMethod>>(async () => null);
vi.mock("@/server/data/account-promptpay", () => ({
  getPayeeAccountChangedFor: (_ctx: unknown, tripId: string, payeeMemberId: string) => payeeAccountChanged(tripId, payeeMemberId),
  payeeReceivingMethodOf: (_ctx: unknown, tripId: string, payeeMemberId: string) => payeeMethod(tripId, payeeMemberId),
}));
const qrSvg = vi.fn((payload: string) => `<svg data-payload="${payload}"/>`);
vi.mock("@/server/qr-svg", () => ({ qrSvg: (payload: string) => qrSvg(payload) }));
const getSettlementFor = vi.fn(async (): Promise<SettlementView | TryAgain | null> => null);
vi.mock("@/server/data/settlement", () => ({
  getSettlementFor: () => getSettlementFor(),
  isTryAgain: (state: object | null) => state !== null && "tryAgain" in state,
}));

const { default: SettlementPage } = await import("./page");
const t = getStrings().settlement;

const T1 = "aaaaaaaaaaaaaaaaaaaaaaaa";
const T2 = "bbbbbbbbbbbbbbbbbbbbbbbb";
const party = (memberId: string, displayName: string, isMe = false) => ({ kind: "member" as const, memberId, displayName, isMe });
/** ต้น (the viewer) pays กาย ฿200 with a QR; แพร pays มิ้นท์ ฿123.45, none of the viewer's. */
const transfers: SettlementTransferView[] = [
  {
    transferId: T1,
    from: party("m1", "ต้น", true),
    to: party("m2", "กาย"),
    satang: 20_000 as Satang,
    status: "todo",
    receiverHasPromptPay: true,
    qr: { masked: "xxx-xxx-5678" as MaskedPromptPayId, last4: "5678", payload: "PAYLOAD-T1" },
  },
  { transferId: T2, from: party("m3", "แพร"), to: party("m4", "มิ้นท์"), satang: 12_345 as Satang, status: "sent", sentAt: "2027-01-13T04:00:00.000Z", receiverHasPromptPay: false },
];
const view = (overrides: Partial<SettlementView> = {}): SettlementView => ({
  tripName: "เชียงใหม่",
  started: true,
  startedAt: "2027-01-13T03:00:00.000Z",
  settled: false,
  settledAt: null,
  recalculatedOn: null,
  version: "0123456789abcdef",
  canStart: false,
  starterNames: ["ต้น"],
  transfers,
  ...overrides,
});
const props = (query: Record<string, string> = {}) =>
  ({ params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve(query) }) as PageProps<"/trips/[tripId]/settlement">;

beforeEach(() => {
  qrSvg.mockClear();
  payeeMethod.mockReset();
  payeeMethod.mockResolvedValue(null);
  revealAction.mockReset();
  isClosedTripFor.mockResolvedValue(false);
  getSettlementFor.mockResolvedValue(view());
});
afterEach(cleanup);

describe("Settlement page (S06c progress, S15)", () => {
  it("is not found for anyone the data layer refuses, and goes to the Trip home before it starts", async () => {
    getSettlementFor.mockResolvedValueOnce(null);
    await expect(SettlementPage(props())).rejects.toBeInstanceOf(NotFound);
    getSettlementFor.mockResolvedValueOnce(view({ started: false }));
    await expect(SettlementPage(props())).rejects.toBeInstanceOf(Redirect);
  });

  it("asks to try again when the reads disagreed, and shows no transfer", async () => {
    getSettlementFor.mockResolvedValueOnce({ tryAgain: true });
    render(await SettlementPage(props()));
    expect(screen.getByRole("alert").textContent).toContain(t.tryAgain.body);
    expect(screen.getByRole("button", { name: t.tryAgain.action })).toBeTruthy();
    expect(screen.queryByText("฿200")).toBeNull();
  });

  it("lists every transfer, links each to its sheet, and makes no QR without an open sheet", async () => {
    render(await SettlementPage(props()));
    const links = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(links).toEqual(expect.arrayContaining([`/trips/t1/settlement?transfer=${T1}`, `/trips/t1/settlement?transfer=${T2}`]));
    expect(qrSvg).not.toHaveBeenCalled();
  });

  it("says when the transfers were worked out again, only when the data layer gives a day", async () => {
    const title = (day: string) => format(t.recalculated.title, { date: formatThaiDate(day) });
    render(await SettlementPage(props()));
    expect(screen.queryByText(t.recalculated.body)).toBeNull();
    cleanup();
    getSettlementFor.mockResolvedValueOnce(view({ recalculatedOn: "2027-01-15" }));
    render(await SettlementPage(props()));
    expect(screen.getByText(title("2027-01-15"))).toBeTruthy();
  });

  it("the share link carries counts only: no amount and no Member", async () => {
    render(await SettlementPage(props()));
    const share = screen.getAllByRole("link").find((a) => a.getAttribute("href")?.startsWith("https://line.me/R/share"))!;
    const text = decodeURIComponent(share.getAttribute("href")!.split("text=")[1]!);
    expect(text).toContain("0 จาก 2");
    expect(text).not.toMatch(/฿|200|123/);
    for (const name of ["ต้น", "กาย", "แพร", "มิ้นท์"]) expect(text).not.toContain(name);
  });

  it("in LINE the share button sends the C7a card: counts and the link, no amount and no Member (SUC-42)", async () => {
    canShareToLine.mockResolvedValue(true);
    render(await SettlementPage(props()));
    fireEvent.click(await screen.findByRole("button", { name: t.share.button }));
    await waitFor(() => expect(shareToLine).toHaveBeenCalledOnce());
    const [card] = shareToLine.mock.calls[0]![0] as Array<{ type: string; altText: string }>;
    expect(card!.type).toBe("flex");
    expect(card!.altText).toBe("เชียงใหม่: เคลียร์แล้ว 0 จาก 2 รายการ");
    const json = JSON.stringify(card);
    expect(json).toContain("https://trippuan.example/trips/t1/settlement");
    expect(json).not.toMatch(/฿|200|123/);
    for (const name of ["ต้น", "กาย", "แพร", "มิ้นท์"]) expect(json).not.toContain(name);
  });

  describe("opened from the pay screen (SUC-102, ?from=pay)", () => {
    // Every anchor, not the accessible links: an open sheet hides the page behind it from the tree.
  const hrefs = () => [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));

    it("the back link returns to the pay screen, the sheet closes onto it", async () => {
      render(await SettlementPage(props({ transfer: T1, from: "pay" })));
      expect(hrefs()).toContain("/trips/t1/pay");
      expect(hrefs()).not.toContain("/trips/t1");
    });

    it("goes to the Trip home without it, and ignores any word but 'pay'", async () => {
      for (const from of [undefined, "https://evil.example", "//evil.example", "Pay"]) {
        cleanup();
        render(await SettlementPage(props(from ? { transfer: T1, from } : { transfer: T1 })));
        expect(hrefs()).toContain("/trips/t1");
        expect(hrefs()).not.toContain("/trips/t1/pay");
        expect(hrefs().join(" ")).not.toContain("evil");
      }
    });
  });

  it("the payer's sheet gets the QR made from the data layer's payload, with the exact amount in it", async () => {
    render(await SettlementPage(props({ transfer: T1 })));
    expect(qrSvg).toHaveBeenCalledExactlyOnceWith("PAYLOAD-T1");
    expect(screen.getByRole("img", { name: /฿200/ })).toBeTruthy();
  });

  // PM on #284's LOW 1: a page's first render holds a QR for the opened transfer only, as before SUC-87.
  it("with two transfers to pay, only the opened one's QR is made, and the other's payload is nowhere in the page", async () => {
    const second = { ...transfers[0]!, transferId: T2, to: party("m4", "มิ้นท์"), qr: { masked: "xxx-xxx-0002" as MaskedPromptPayId, last4: "0002", payload: "PAYLOAD-T2" } };
    getSettlementFor.mockResolvedValue(view({ transfers: [transfers[0]!, second] }));
    render(await SettlementPage(props({ transfer: T1 })));
    expect(qrSvg).toHaveBeenCalledExactlyOnceWith("PAYLOAD-T1");
    expect(document.body.innerHTML).not.toContain("PAYLOAD-T2");
  });

  it("on a Closed Trip (SUC-28) the payer's sheet has no \"โอนแล้ว\": open transfers stay view-only", async () => {
    render(await SettlementPage(props({ transfer: T1 })));
    expect(screen.getByRole("button", { name: getStrings().settlement.pay.sent })).toBeTruthy();
    cleanup();
    isClosedTripFor.mockResolvedValue(true);
    render(await SettlementPage(props({ transfer: T1 })));
    expect(screen.queryByRole("button", { name: getStrings().settlement.pay.sent })).toBeNull();
  });

  it("the receiver's sheet offers ได้รับแล้ว, a Left member's too: the page goes by the data layer's isMe alone", async () => {
    // getSettlementFor gives a Left member their own isMe like anyone else's.
    const toMe = { ...transfers[1]!, to: party("m4", "มิ้นท์", true) };
    getSettlementFor.mockResolvedValueOnce(view({ transfers: [transfers[0]!, toMe] }));
    render(await SettlementPage(props({ transfer: T2 })));
    expect(screen.getByRole("button", { name: t.receive.confirm })).toBeTruthy();
  });

  it("tells the payer of a transfer to a Member that the receiver changed their PromptPay lately (SUC-48)", async () => {
    const notice = format(getStrings().receivingAccount.notice.title, { name: "กาย", date: formatThaiDate("2027-01-12") });
    payeeAccountChanged.mockClear();
    payeeAccountChanged.mockResolvedValueOnce({ holderName: "กาย", changedOn: "2027-01-12" });
    render(await SettlementPage(props({ transfer: T1 })));
    expect(payeeAccountChanged).toHaveBeenCalledExactlyOnceWith("t1", "m2");
    expect(screen.getByText(notice)).toBeTruthy();
    cleanup();
    // Not the viewer's to pay: the gated read is not even asked.
    payeeAccountChanged.mockClear();
    render(await SettlementPage(props({ transfer: T2 })));
    expect(payeeAccountChanged).not.toHaveBeenCalled();
    expect(screen.queryByText(getStrings().receivingAccount.notice.body)).toBeNull();
  });

  it("plays the celebration only for the receiver straight after \"ได้รับแล้ว\" (celebrate=1); otherwise its still frame", async () => {
    const R = "cccccccccccccccccccccccc-0";
    const received: SettlementTransferView = {
      transferId: R,
      from: party("m2", "กาย"),
      to: party("m1", "ต้น", true),
      satang: 5_000 as Satang,
      status: "received",
      receivedAt: "2027-01-13T05:00:00.000Z",
      receiverHasPromptPay: true,
    };
    const asPayer: SettlementTransferView = { ...received, from: party("m1", "ต้น", true), to: party("m2", "กาย") };
    const played = () => document.querySelector(".tp-play") !== null;
    // The celebration skips its confetti under reduced motion; jsdom has no matchMedia of its own.
    vi.stubGlobal("matchMedia", () => ({ matches: true }));

    getSettlementFor.mockResolvedValue(view({ transfers: [received] }));
    render(await SettlementPage(props({ transfer: R, celebrate: "1" })));
    expect(played()).toBe(true);
    cleanup();
    render(await SettlementPage(props({ transfer: R })));
    expect(played()).toBe(false);
    cleanup();
    getSettlementFor.mockResolvedValue(view({ transfers: [asPayer] }));
    render(await SettlementPage(props({ transfer: R, celebrate: "1" })));
    expect(played()).toBe(false);
    vi.unstubAllGlobals();
  });

  it("a sheet the data layer gave no QR shows none: nothing is made for a viewer who doesn't pay", async () => {
    render(await SettlementPage(props({ transfer: T2 })));
    expect(qrSvg).not.toHaveBeenCalled();
    expect(screen.queryByRole("img", { name: /QR/ })).toBeNull();
  });

  describe("a transfer to a Name-only Member (SUC-82)", () => {
    /** แพร → มิ้นท์, where มิ้นท์ is a Name-only Member and ต้น (the viewer) is neither side. */
    const toNameOnly = (onBehalf: NonNullable<SettlementTransferView["onBehalf"]>) => view({ transfers: [transfers[0]!, { ...transfers[1]!, onBehalf }] });

    it("only whoever the data layer lets confirm gets ยืนยันแทน, and never on a Closed Trip", async () => {
      getSettlementFor.mockResolvedValue(toNameOnly({ by: "creator", mayConfirm: true, confirmerName: "ต้น" }));
      render(await SettlementPage(props({ transfer: T2 })));
      expect(screen.getByRole("button", { name: t.onBehalf.button })).toBeTruthy();
      cleanup();
      isClosedTripFor.mockResolvedValue(true);
      render(await SettlementPage(props({ transfer: T2 })));
      expect(screen.queryByRole("button", { name: t.onBehalf.button })).toBeNull();
      cleanup();
      isClosedTripFor.mockResolvedValue(false);
      getSettlementFor.mockResolvedValue(toNameOnly({ by: "creator", mayConfirm: false, confirmerName: "กาย" }));
      render(await SettlementPage(props({ transfer: T2 })));
      expect(screen.queryByRole("button", { name: t.onBehalf.button })).toBeNull();
      expect(screen.getByText("รอกายยืนยันแทนมิ้นท์")).toBeTruthy();
    });

    it("the payer who told gets the undo, not on a Closed Trip; a payer who hasn't told gets none", async () => {
      const mine = { ...transfers[1]!, from: party("m3", "แพร", true) };
      getSettlementFor.mockResolvedValue(view({ transfers: [mine] }));
      render(await SettlementPage(props({ transfer: T2 })));
      expect(screen.getByRole("button", { name: t.undo.button })).toBeTruthy();
      cleanup();
      isClosedTripFor.mockResolvedValue(true);
      render(await SettlementPage(props({ transfer: T2 })));
      expect(screen.queryByRole("button", { name: t.undo.button })).toBeNull();
      cleanup();
      isClosedTripFor.mockResolvedValue(false);
      getSettlementFor.mockResolvedValue(view());
      render(await SettlementPage(props({ transfer: T1 })));
      expect(screen.queryByRole("button", { name: t.undo.button })).toBeNull();
    });

    it("solo: the payer's own button clears it, and there is no plain โอนแล้ว", async () => {
      const solo = { ...transfers[0]!, qr: undefined, receiverHasPromptPay: false, onBehalf: { by: "payer", mayConfirm: true } as const };
      getSettlementFor.mockResolvedValue(view({ transfers: [solo] }));
      render(await SettlementPage(props({ transfer: T1 })));
      expect(screen.getByRole("button", { name: t.pay.sentSolo })).toBeTruthy();
      expect(screen.queryByRole("button", { name: t.pay.sent })).toBeNull();
    });
  });

  describe("the payer of a receiver with no QR to show (SUC-87)", () => {
    // Example values only. What the gate gives a page: masked, and a payload only for PromptPay.
    const BANK = { payee: { memberId: "m2", displayName: "กาย" }, method: { kind: "bank", account: { bankCode: "004", last4: "0000", shortName: "ชื่อ ท." } }, payload: null } as NonNullable<PayeeMethod>;
    /** ต้น (the viewer) pays กาย, who has no PromptPay: the data layer gave no QR. */
    const noQr = () => view({ transfers: [{ ...transfers[0]!, receiverHasPromptPay: false, qr: undefined }, transfers[1]!] });

    it("a bank account: read through the gate for that Member, shown masked with copy, and no QR", async () => {
      getSettlementFor.mockResolvedValue(noQr());
      payeeMethod.mockResolvedValue(BANK);
      render(await SettlementPage(props({ transfer: T1 })));
      expect(payeeMethod).toHaveBeenCalledExactlyOnceWith("t1", "m2");
      expect(screen.getByText("กสิกรไทย")).toBeTruthy();
      expect(screen.getByText("···· 0000")).toBeTruthy();
      expect(screen.getByText("ชื่อ ท.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "คัดลอกเลขบัญชี" })).toBeTruthy();
      expect(screen.queryByRole("img", { name: /QR/ })).toBeNull();
      expect(qrSvg).not.toHaveBeenCalled();
      // The show / copy action is only bound here: nothing is asked of it while the page renders.
      expect(revealAction).not.toHaveBeenCalled();
    });

    it("a changed bank account: the notice talks about the account, not a QR", async () => {
      getSettlementFor.mockResolvedValue(noQr());
      payeeMethod.mockResolvedValue(BANK);
      payeeAccountChanged.mockResolvedValueOnce({ holderName: "กาย", changedOn: "2027-01-12" });
      render(await SettlementPage(props({ transfer: T1 })));
      expect(screen.getByText(getStrings().receivingAccount.notice.bodyBank)).toBeTruthy();
      expect(screen.queryByText(getStrings().receivingAccount.notice.body)).toBeNull();
    });

    it("nothing on file: says so, in the new words", async () => {
      getSettlementFor.mockResolvedValue(noQr());
      render(await SettlementPage(props({ transfer: T1 })));
      expect(screen.getByRole("heading", { name: "กายยังไม่ได้ใส่บัญชีรับเงิน" })).toBeTruthy();
    });

    it("with a QR the gate is not asked a second time", async () => {
      render(await SettlementPage(props({ transfer: T1 })));
      expect(payeeMethod).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: getStrings().pay.saveQr })).toBeTruthy();
    });

    it("§10.2: someone who doesn't pay it, and a Closed Trip's payer, get no account read at all", async () => {
      render(await SettlementPage(props({ transfer: T2 })));
      expect(payeeMethod).not.toHaveBeenCalled();
      cleanup();
      getSettlementFor.mockResolvedValue(noQr());
      isClosedTripFor.mockResolvedValue(true);
      render(await SettlementPage(props({ transfer: T1 })));
      expect(payeeMethod).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "คัดลอกเลขบัญชี" })).toBeNull();
    });
  });
});
