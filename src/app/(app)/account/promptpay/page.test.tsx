// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MaskedBankAccount } from "@/domain/bank-account";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import { getStrings } from "@/strings";

// The method choice (a radio group) and the sheets measure themselves.
beforeAll(() => {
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

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/account/promptpay" }));
// Signed in with LINE `signedInMinutesAgo` minutes ago (SUC-48, ADR 0008 §4: every set needs under 10).
let signedInMinutesAgo = 0;
const requireActor = vi.fn<(returnTo: string) => Promise<{ userId: string; name: string; signedInAt: string }>>(async () => ({
  userId: "U1",
  name: "แพร",
  signedInAt: new Date(Date.now() - signedInMinutesAgo * 60_000).toISOString(),
}));
vi.mock("@/server/auth/session", () => ({ requireActor: (returnTo: string) => requireActor(returnTo) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
type Waiting = { method: MaskedReceivingMethod; effectiveAt: string };
const mine = vi.fn(async (): Promise<{ method: MaskedReceivingMethod | null; waiting: Waiting | null; rowWithNoMethodInUse?: boolean } | null> => ({ method: null, waiting: null }));
vi.mock("@/server/data/account-promptpay", () => ({ getMyPersonalAccountFor: () => mine() }));
// The wait rule's own module reads the database: only its number is needed here.
vi.mock("@/server/data/receiving-account-delay", () => ({ PERSONAL_ACCOUNT_DELAY_MS: 60 * 60 * 1000 }));
const cancelAction = vi.fn(async (): Promise<{ ok: true; data: "cancelled" | "nothing" } | { ok: false; error: "failed" }> => ({ ok: true, data: "cancelled" }));
vi.mock("./actions", () => ({ setMyPromptPayAction: vi.fn(), removeMyPromptPayAction: vi.fn(), cancelMyPersonalAccountChangeAction: () => cancelAction() }));
// Example values only.
const PHONE: MaskedReceivingMethod = { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5432" as MaskedPromptPayId, last4: "5432" };
const BANK: MaskedReceivingMethod = { kind: "bank", account: { bankCode: "004", last4: "7890", shortName: "บุญมา ส." } as MaskedBankAccount };
const onFile = (method: MaskedReceivingMethod, waiting: Waiting | null = null) => mine.mockResolvedValueOnce({ method, waiting });
vi.mock("../../trips/_components/read-qr", () => ({ readQrInBrowser: vi.fn() }));

// SUC-59 safety net: the callback's cookie after an unproven forced login, and the browser it came from.
let notProvenCookie: string | undefined;
let userAgent = "";
const IN_LINE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.20.0";
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "tp_fresh_not_proven" && notProvenCookie ? { value: notProvenCookie } : undefined) }),
  headers: async () => ({ get: (name: string) => (name === "user-agent" ? userAgent : null) }),
}));
vi.mock("@/server/env", async (original) => ({
  ...(await original<typeof import("@/server/env")>()),
  readAppOriginEnv: () => ({ APP_ORIGIN: "https://trippuan.example" }),
}));

const { default: MyPromptPayPage } = await import("./page");
const props = (query: Record<string, string> = {}) => ({ searchParams: Promise.resolve(query) }) as PageProps<"/account/promptpay">;
const t = getStrings().myPromptPay;

afterEach(() => {
  cleanup();
  signedInMinutesAgo = 0;
  notProvenCookie = undefined;
  userAgent = "";
});

describe("My PromptPay page (SUC-38)", () => {
  it("needs a session; with nothing on file it opens on the field, with no remove", async () => {
    render(await MyPromptPayPage(props()));
    expect(requireActor).toHaveBeenCalledWith("/account/promptpay");
    expect(screen.getAllByText(t.title).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: t.save })).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.remove })).toBeNull();
    expect(document.querySelector('a[href="/"]')).not.toBeNull();
  });

  it("shows the actor's own number masked, and offers to remove it", async () => {
    onFile(PHONE);
    render(await MyPromptPayPage(props()));
    expect(screen.getByText(/xxx-xxx-5432/)).toBeTruthy();
    expect(screen.getByRole("button", { name: t.remove })).toBeTruthy();
  });

  it("goes back to the Members screen it came from, built from a checked ID only", async () => {
    render(await MyPromptPayPage(props({ from: "t1" })));
    expect(document.querySelector('a[href="/trips/t1/members"]')).not.toBeNull();
    cleanup();
    render(await MyPromptPayPage(props({ from: "//evil.example" })));
    expect(document.querySelector('a[href="//evil.example/members"]')).toBeNull();
    expect(document.querySelector('a[href="/"]')).not.toBeNull();
  });

  it("shows the toast it was sent back with", async () => {
    render(await MyPromptPayPage(props({ promptPay: "removed" })));
    expect(await screen.findByText(t.toast.removed)).toBeTruthy();
  });

  describe("with a sign-in over 10 minutes old (SUC-48)", () => {
    const s = getStrings().reauth;
    const lineHref = () => new URL(screen.getByRole("link", { name: s.button }).getAttribute("href")!, "https://trippuan.example");

    it("asks for a fresh LINE sign-in before a first account too, before anything is typed (ADR 0008 §4)", async () => {
      signedInMinutesAgo = 11;
      render(await MyPromptPayPage(props()));
      expect(screen.getByText(s.title)).toBeTruthy();
      expect(screen.queryByRole("button", { name: t.save })).toBeNull();
      expect(screen.queryByRole("radiogroup")).toBeNull();
    });

    it("asks for a fresh LINE sign-in before changing the account on file, coming back to this screen", async () => {
      signedInMinutesAgo = 11;
      onFile(PHONE);
      render(await MyPromptPayPage(props({ from: "t1" })));
      expect(screen.getByText(s.reason.myPromptPay)).toBeTruthy();
      expect(screen.queryByRole("button", { name: t.save })).toBeNull();
      // What is on file still shows, masked; changing and removing wait for the sign-in.
      expect(screen.getByText(/xxx-xxx-5432/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: t.change })).toBeNull();
      expect(screen.queryByRole("button", { name: t.remove })).toBeNull();
      expect(lineHref().pathname).toBe("/auth/line/start");
      expect(lineHref().searchParams.get("fresh")).toBe("1");
      expect(lineHref().searchParams.get("returnTo")).toBe("/account/promptpay?from=t1");
      expect(screen.getByRole("link", { name: s.cancel }).getAttribute("href")).toBe("/trips/t1/members");
    });

    it("asks too when a save was refused as a change (a number added after removing one)", async () => {
      signedInMinutesAgo = 11;
      render(await MyPromptPayPage(props({ reauth: "1" })));
      expect(screen.getByText(s.title)).toBeTruthy();
      expect(lineHref().searchParams.get("returnTo")).toBe("/account/promptpay");
    });

    it("after an unproven one-tap try, the fallback panel: the password route back to this screen (SUC-62)", async () => {
      signedInMinutesAgo = 11; // an unproven session is never fresh
      notProvenCookie = "1";
      userAgent = IN_LINE;
      onFile(PHONE);
      render(await MyPromptPayPage(props({ from: "t1" })));
      expect(screen.getByText(s.fallback.title)).toBeTruthy();
      const start = new URL(screen.getByRole("link", { name: s.fallback.button }).getAttribute("href")!, "https://trippuan.example");
      expect(start.pathname).toBe("/auth/line/start");
      expect(start.searchParams.get("fresh")).toBe("password");
      expect(start.searchParams.get("returnTo")).toBe("/account/promptpay?from=t1");
      expect(screen.queryByRole("link", { name: s.button })).toBeNull();
      expect(screen.queryByRole("button", { name: t.save })).toBeNull();
    });

    it("shows the form once signed in again", async () => {
      signedInMinutesAgo = 9;
      onFile(PHONE);
      render(await MyPromptPayPage(props({ reauth: "1" })));
      expect(screen.queryByText(s.title)).toBeNull();
      expect(screen.getByRole("button", { name: t.remove })).toBeTruthy();
    });
  });

  describe("a bank account (SUC-87)", () => {
    it("shows the bank, the last 4 digits and the short name only, with the bank's own remove", async () => {
      onFile(BANK);
      render(await MyPromptPayPage(props()));
      expect(screen.getByText("กสิกรไทย ···· 7890")).toBeTruthy();
      expect(screen.getByText("บุญมา ส.")).toBeTruthy();
      expect(screen.getByRole("button", { name: t.bank.remove })).toBeTruthy();
    });
  });

  describe("a replaced account that waits (ADR 0008 §6)", () => {
    const WAITING: Waiting = { method: BANK, effectiveAt: "2027-04-08T10:40:00.000Z" };
    const p = getStrings().receivingAccount.pending;

    it("says so above the form with masked values and the wait's own hours, and nothing when none waits", async () => {
      render(await MyPromptPayPage(props()));
      expect(screen.queryByText("บัญชีใหม่จะเริ่มใช้ใน 1 ชั่วโมง")).toBeNull();
      cleanup();
      onFile(PHONE, WAITING);
      render(await MyPromptPayPage(props()));
      expect(screen.getByText("บัญชีใหม่จะเริ่มใช้ใน 1 ชั่วโมง")).toBeTruthy();
      expect(screen.getByText(/บัญชีใหม่ กสิกรไทย ···· 7890 จะเริ่มใช้ .*17:40.* ระหว่างนี้คนที่โอนให้คุณยังเห็นบัญชีเดิม ···· 5432/)).toBeTruthy();
      expect(screen.getByText("ทุกครั้งที่เปลี่ยนบัญชีต้องรอ 1 ชั่วโมง ถ้าคุณไม่ได้ขอเปลี่ยน กดยกเลิก")).toBeTruthy();
      // Below it, the account payers still see.
      expect(screen.getByText(/xxx-xxx-5432/)).toBeTruthy();
    });

    it("shows on a sign-in too old to change anything, and cancels there (a normal session is enough)", async () => {
      signedInMinutesAgo = 60;
      onFile(PHONE, WAITING);
      render(await MyPromptPayPage(props()));
      expect(screen.getByText(getStrings().reauth.title)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: t.wait.cancel }));
      expect(screen.getByRole("heading", { name: p.sheet.title })).toBeTruthy();
      expect(cancelAction).not.toHaveBeenCalled();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: p.sheet.confirm }));
      });
      expect(cancelAction).toHaveBeenCalledTimes(1);
      expect(await screen.findByText(p.cancelled)).toBeTruthy();
    });

    it("says when there was nothing left to cancel, or it failed", async () => {
      for (const [answer, line] of [
        [{ ok: true, data: "nothing" }, p.cancelGone],
        [{ ok: false, error: "failed" }, p.cancelFailed],
      ] as const) {
        cancelAction.mockResolvedValueOnce(answer);
        onFile(PHONE, WAITING);
        render(await MyPromptPayPage(props()));
        fireEvent.click(screen.getByRole("button", { name: t.wait.cancel }));
        await act(async () => {
          fireEvent.click(screen.getByRole("button", { name: p.sheet.confirm }));
        });
        expect(await screen.findByText(line)).toBeTruthy();
        cleanup();
      }
    });

    it("names only the new account when none is in use meanwhile", async () => {
      mine.mockResolvedValueOnce({ method: null, waiting: WAITING });
      render(await MyPromptPayPage(props()));
      expect(screen.getByText(/^บัญชีใหม่ กสิกรไทย ···· 7890 จะเริ่มใช้ [^ร]*$/)).toBeTruthy();
    });
  });

  // The designer's review of #286. The page only passes on what the data layer says of the person's own
  // row; the server decides the wait when the save runs.
  describe("a bank account set after a remove (ADR 0008 §6)", () => {
    const readBack = () => {
      fireEvent.click(screen.getByRole("radio", { name: /บัญชีธนาคาร/ }));
      fireEvent.change(screen.getByRole("combobox", { name: "ธนาคาร" }), { target: { value: "004" } });
      fireEvent.change(screen.getByRole("textbox", { name: "เลขบัญชี" }), { target: { value: "0001112223" } });
      fireEvent.change(screen.getByRole("textbox", { name: "ชื่อบัญชี" }), { target: { value: "ชื่อ ทดสอบ" } });
      fireEvent.click(screen.getByRole("button", { name: "บันทึกบัญชีรับเงิน" }));
      return screen.getByRole("dialog", { name: "เช็กบัญชีก่อนบันทึก" }).textContent ?? "";
    };
    const WAITS = "บัญชีนี้จะเริ่มใช้ใน 1 ชั่วโมง ระหว่างนี้คนที่โอนให้คุณยังไม่เห็นบัญชีของคุณ";

    it("a row with no method in use: the read-back sheet says the account waits, by the rule's own hours", async () => {
      mine.mockResolvedValueOnce({ method: null, waiting: null, rowWithNoMethodInUse: true });
      render(await MyPromptPayPage(props()));
      expect(readBack()).toContain(WAITS);
    });

    it("no row at all (a first account): the sheet says nothing of a wait", async () => {
      mine.mockResolvedValueOnce({ method: null, waiting: null, rowWithNoMethodInUse: false });
      render(await MyPromptPayPage(props()));
      const text = readBack();
      expect(text).toContain("0001112223");
      expect(text).not.toContain("จะเริ่มใช้ใน");
    });
  });

  // Security's LOW 2 on #279: a save redirects to this same route, so React would keep the form's state.
  describe("after a save, a cancel or a remove, the form starts again: nothing typed stays (SUC-87)", () => {
    const WAITING: Waiting = { method: BANK, effectiveAt: "2027-04-08T10:40:00.000Z" };
    // Fake values only.
    const NUMBER = "0001112223";
    const NAME = "ชื่อ ทดสอบ";
    const typeBank = () => {
      fireEvent.click(screen.getByRole("radio", { name: /บัญชีธนาคาร/ }));
      fireEvent.change(screen.getByRole("combobox", { name: "ธนาคาร" }), { target: { value: "004" } });
      fireEvent.change(screen.getByRole("textbox", { name: "เลขบัญชี" }), { target: { value: NUMBER } });
      fireEvent.change(screen.getByRole("textbox", { name: "ชื่อบัญชี" }), { target: { value: NAME } });
    };
    const nothingTypedStays = () => {
      expect(screen.queryAllByRole("textbox")).toHaveLength(0);
      expect(screen.queryByDisplayValue(NUMBER)).toBeNull();
      expect(screen.queryByDisplayValue(NAME)).toBeNull();
      expect(document.body.innerHTML).not.toContain(NUMBER);
      expect(document.body.innerHTML).not.toContain(NAME);
    };

    it("a first bank account: the fields and the typed number are gone, and the masked account shows", async () => {
      const { rerender } = render(await MyPromptPayPage(props()));
      typeBank();
      expect(screen.getByDisplayValue(NUMBER)).toBeTruthy();
      // The save's redirect: the same route, now with the account on file.
      onFile(BANK);
      rerender(await MyPromptPayPage(props({ promptPay: "saved" })));
      nothingTypedStays();
      expect(screen.getByText("กสิกรไทย ···· 7890")).toBeTruthy();
      expect(screen.getByText("บุญมา ส.")).toBeTruthy();
    });

    it("a replace that waits: the old account still shows, masked, under the wait", async () => {
      onFile(PHONE);
      const { rerender } = render(await MyPromptPayPage(props()));
      fireEvent.click(screen.getByRole("button", { name: "เปลี่ยน" }));
      typeBank();
      onFile(PHONE, WAITING);
      rerender(await MyPromptPayPage(props({ promptPay: "waiting" })));
      nothingTypedStays();
      expect(screen.getByText("บัญชีใหม่จะเริ่มใช้ใน 1 ชั่วโมง")).toBeTruthy();
      expect(screen.getByText(/xxx-xxx-5432/)).toBeTruthy();
    });

    it("a replace by an account that masks the same (same bank, last 4 digits and short name)", async () => {
      onFile(BANK);
      const { rerender } = render(await MyPromptPayPage(props()));
      fireEvent.click(screen.getByRole("button", { name: "เปลี่ยน" }));
      typeBank();
      onFile(BANK);
      rerender(await MyPromptPayPage(props({ promptPay: "changed" })));
      nothingTypedStays();
    });

    it("a cancelled wait (the page is read again with no redirect)", async () => {
      onFile(PHONE, WAITING);
      const { rerender } = render(await MyPromptPayPage(props()));
      fireEvent.click(screen.getByRole("button", { name: "เปลี่ยน" }));
      typeBank();
      onFile(PHONE);
      rerender(await MyPromptPayPage(props()));
      nothingTypedStays();
    });

    it("typing is kept while nothing on file changes (a refused save renders the same page)", async () => {
      const { rerender } = render(await MyPromptPayPage(props()));
      typeBank();
      rerender(await MyPromptPayPage(props()));
      expect(screen.getByDisplayValue(NUMBER)).toBeTruthy();
    });
  });
});
