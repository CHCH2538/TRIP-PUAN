// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import type { TripView } from "@/server/data/trips";
import { getStrings } from "@/strings";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
// Signed in with LINE `signedInMinutesAgo` minutes ago (SUC-48: a change needs under 10).
let signedInMinutesAgo = 0;
vi.mock("@/server/auth/session", () => ({
  requireActor: vi.fn(async () => ({ userId: "U1", name: "แพร", signedInAt: new Date(Date.now() - signedInMinutesAgo * 60_000).toISOString() })),
}));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const account = vi.fn(async (): Promise<{ method: MaskedReceivingMethod | null } | null> => null);
const PHONE_5678: MaskedReceivingMethod = { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5678" as MaskedPromptPayId, last4: "5678" };
const mine = (method: MaskedReceivingMethod | null = PHONE_5678) => ({ method });
const trip = { id: "t1", name: "ญี่ปุ่นหน้าหนาว" } as TripView;
type MyAccount = Awaited<ReturnType<typeof import("@/server/data/account-promptpay").getMyPersonalAccountFor>>;
const personal = vi.fn(async (): Promise<MyAccount> => ({ method: null, waiting: null, rowWithNoMethodInUse: false }));
let waits = false;
let waiting: object | null = null;
vi.mock("@/server/data/pool-wallets", () => ({
  getTripAccountFor: () => account(),
  receivingAccountChangeWaitsFor: async () => waits,
  getWaitingReceivingAccountFor: async () => waiting,
}));
vi.mock("@/server/data/trips", () => ({ getTripFor: async () => trip }));
vi.mock("@/server/data/account-promptpay", () => ({ getMyPersonalAccountFor: () => personal() }));
vi.mock("./actions", () => ({ changeReceivingAccountAction: vi.fn() }));
vi.mock("../../_components/read-qr", () => ({ readQrInBrowser: vi.fn() }));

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

const { default: ChangePromptPayPage } = await import("./page");
const props = (query: Record<string, string> = {}) =>
  ({ params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve(query) }) as PageProps<"/trips/[tripId]/promptpay">;

afterEach(() => {
  cleanup();
  signedInMinutesAgo = 0;
  notProvenCookie = undefined;
  userAgent = "";
  waits = false;
  waiting = null;
});

describe("Change receiving account page (SUC-48)", () => {
  it("is not found for anyone but the current Money holder of an open Trip", async () => {
    await expect(ChangePromptPayPage(props())).rejects.toBeInstanceOf(NotFound);
  });

  it("shows the account now, masked, and goes back where it was opened from", async () => {
    account.mockResolvedValueOnce(mine());
    render(await ChangePromptPayPage(props({ from: "settings" })));
    expect(screen.getByText(getStrings().receivingAccount.change.title)).toBeTruthy();
    expect(screen.getByText("ทริป ญี่ปุ่นหน้าหนาว · เงินกองกลางโอนเข้าบัญชีนี้")).toBeTruthy();
    expect(screen.getByText("xxx-xxx-5678")).toBeTruthy();
    expect(document.querySelector('a[href="/trips/t1/settings"]')).not.toBeNull();
  });

  it("says a change already waits, and that saving restarts the 12 hours (SUC-62)", async () => {
    const line = getStrings().receivingAccount.change.pendingLine;
    account.mockResolvedValue(mine());
    render(await ChangePromptPayPage(props()));
    expect(screen.queryByText(line)).toBeNull();
    cleanup();
    waiting = {
      last4: "5432",
      oldLast4: "5678",
      effectiveAt: "2026-12-06T19:30:00.000Z",
      requestedAt: "2026-12-06T07:30:00.000Z",
      requestedByName: "ต้น",
      holderName: "แพร",
      creatorName: "ต้น",
      holderIsCreator: false,
      canCancel: true,
    };
    render(await ChangePromptPayPage(props()));
    expect(screen.getByText(line)).toBeTruthy();
    // §4a: the banner, with the Money holder's way to cancel.
    expect(screen.getByText(getStrings().receivingAccount.pending.title)).toBeTruthy();
    expect(screen.getByRole("button", { name: getStrings().receivingAccount.pending.cancel })).toBeTruthy();
    account.mockReset();
    account.mockResolvedValue(null);
  });

  it("a Trip with no Trip account yet is a first set: its own title, nothing to replace, and no wait (SUC-86)", async () => {
    const t = getStrings().receivingAccount.change;
    account.mockResolvedValueOnce(mine(null));
    render(await ChangePromptPayPage(props()));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.setTitle);
    expect(screen.getByRole("button", { name: t.save })).toBeTruthy();
    expect(screen.queryByText(t.current)).toBeNull();
    expect(screen.queryByText(t.pendingLine)).toBeNull();
  });

  it("offers the Money holder's own Personal account as the first choice, masked, and never carries its number", async () => {
    personal.mockResolvedValueOnce({ method: { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-4321" as MaskedPromptPayId, last4: "4321" }, waiting: null, rowWithNoMethodInUse: false });
    account.mockResolvedValueOnce(mine(null));
    render(await ChangePromptPayPage(props()));
    const choice = screen.getByRole("radiogroup", { name: getStrings().createTrip.money.account.label });
    expect(choice.textContent).toContain("พร้อมเพย์ ···· 4321");
    expect(document.body.innerHTML).not.toMatch(/xxx-xxx-4321|0812345678/);
  });

  describe("with a sign-in over 10 minutes old (SUC-48)", () => {
    const s = getStrings().reauth;

    it("asks for a fresh LINE sign-in that comes back to this same screen, instead of the form", async () => {
      signedInMinutesAgo = 11;
      account.mockResolvedValueOnce(mine());
      render(await ChangePromptPayPage(props({ from: "settings" })));
      expect(screen.getByText(s.title)).toBeTruthy();
      expect(screen.getByText(s.reason.promptpay)).toBeTruthy();
      const line = screen.getByRole("link", { name: s.button });
      const href = new URL(line.getAttribute("href")!, "https://trippuan.example");
      expect(href.pathname).toBe("/auth/line/start");
      expect(href.searchParams.get("fresh")).toBe("1");
      expect(href.searchParams.get("returnTo")).toBe("/trips/t1/promptpay?from=settings");
      expect(screen.getByRole("link", { name: s.cancel }).getAttribute("href")).toBe("/trips/t1/settings");
      expect(screen.queryByText(getStrings().receivingAccount.change.submit)).toBeNull();
    });

    it("shows the form again with a sign-in 9 minutes old", async () => {
      signedInMinutesAgo = 9;
      account.mockResolvedValueOnce(mine());
      render(await ChangePromptPayPage(props()));
      expect(screen.queryByText(s.title)).toBeNull();
      expect(screen.getByText("xxx-xxx-5678")).toBeTruthy();
    });

    describe("back from a one-tap try that came back unproven (SUC-59, SUC-62)", () => {
      const holder = () => account.mockResolvedValueOnce(mine());

      it("on a phone: the fallback panel, its password route back to this same screen, never the one-tap button", async () => {
        signedInMinutesAgo = 11; // an unproven session is never fresh
        notProvenCookie = "1";
        userAgent = IN_LINE;
        holder();
        render(await ChangePromptPayPage(props({ from: "settings" })));
        expect(screen.getByText(s.fallback.title)).toBeTruthy();
        const start = new URL(screen.getByRole("link", { name: s.fallback.button }).getAttribute("href")!, "https://trippuan.example");
        expect(start.pathname).toBe("/auth/line/start");
        expect(start.searchParams.get("fresh")).toBe("password");
        expect(start.searchParams.get("returnTo")).toBe("/trips/t1/promptpay?from=settings");
        expect(screen.queryByRole("link", { name: s.button })).toBeNull();
        expect(screen.queryByText(getStrings().receivingAccount.change.submit)).toBeNull();
      });

      it("the flag grants nothing: with it set, a session that isn't fresh still gets no form", async () => {
        signedInMinutesAgo = 11;
        notProvenCookie = "1";
        userAgent = IN_LINE;
        holder();
        render(await ChangePromptPayPage(props()));
        expect(screen.getByRole("link", { name: s.fallback.button })).toBeTruthy();
        expect(screen.queryByText(getStrings().receivingAccount.change.submit)).toBeNull();
      });

      it("a query can't switch the panel: without the callback's cookie it is the one-tap panel", async () => {
        signedInMinutesAgo = 11;
        userAgent = IN_LINE;
        holder();
        render(await ChangePromptPayPage(props({ from: "settings", openExternalBrowser: "1", freshNotProven: "1", tp_fresh_not_proven: "1" })));
        expect(screen.queryByText(s.fallback.title)).toBeNull();
        expect(screen.getByRole("link", { name: s.button })).toBeTruthy();
      });
    });

    it("is still not found for anyone but the Money holder", async () => {
      signedInMinutesAgo = 11;
      await expect(ChangePromptPayPage(props())).rejects.toBeInstanceOf(NotFound);
    });
  });
});
