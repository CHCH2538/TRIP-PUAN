// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import type { TripMoneyView } from "@/server/data/trip-money";
import type { TripView } from "@/server/data/trips";
import { getStrings } from "@/strings";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const push = vi.fn();
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound(), useRouter: () => ({ push }) }));
vi.mock("@/server/auth/session", () => ({ requireActor: vi.fn(async () => ({ userId: "U1", name: "ต้น" })) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const getTrip = vi.fn(async (): Promise<TripView | null> => null);
vi.mock("@/server/data/trips", () => ({ getTripFor: () => getTrip() }));
const tripAccount = vi.fn(async (): Promise<{ method: MaskedReceivingMethod | null } | null> => null);
const PHONE_5678: MaskedReceivingMethod = { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5678" as MaskedPromptPayId, last4: "5678" };
vi.mock("@/server/data/pool-wallets", () => ({ getTripAccountFor: () => tripAccount(), getReceivingAccountStatusFor: () => accountStatus(), getWaitingReceivingAccountFor: async () => null }));
const accountStatus = vi.fn(async (): Promise<{ waiting: object | null; recent: null }> => ({ waiting: null, recent: null }));
const tripMoney = vi.fn(async (): Promise<TripMoneyView | null> => null);
vi.mock("@/server/data/trip-money", () => ({ getTripMoneyFor: () => tripMoney() }));
const updateTripLookAction = vi.fn<(input: unknown) => Promise<ActionResult>>(async () => ({ ok: true, data: undefined }));
vi.mock("../../actions", () => ({ updateTripLookAction: (input: unknown) => updateTripLookAction(input) }));
const lifecycleAction = vi.fn(async () => ({ ok: true, data: undefined }) as ActionResult);
vi.mock("./actions", () => ({ archiveTripAction: lifecycleAction, unarchiveTripAction: lifecycleAction, deleteTripAction: lifecycleAction, setMoneyModeAction: (...args: unknown[]) => moneyAction("mode", ...args), setTripBudgetAction: (...args: unknown[]) => moneyAction("budget", ...args) }));
const moneyAction = vi.fn<(...args: unknown[]) => Promise<ActionResult>>(async () => ({ ok: true, data: undefined }));
const facts = vi.fn(async () => ({ memberCount: 4, poolSatang: 1_250_000, hasOpenBalance: true, hasMoney: true }));
vi.mock("@/server/data/trip-lifecycle", () => ({ getDeleteTripFactsFor: () => facts() }));

// The real sheets in place of the lazy ones, so the page renders them at once here (SUC-107).
vi.mock("./_components/settings-sheets", async () => ({
  PreloadSheets: () => null,
  ArchiveTripSheet: (await import("./_components/archive-trip-sheet")).ArchiveTripSheet,
  DeleteTripSheet: (await import("./_components/delete-trip-sheet")).DeleteTripSheet,
  BudgetSheet: (await import("./_components/budget-sheet")).BudgetSheet,
  MoneyModeSheet: (await import("./_components/money-mode-sheet")).MoneyModeSheet,
}));

const { default: TripSettingsPage } = await import("./page");
const strings = getStrings();

afterEach(cleanup);

const trip: TripView = {
  id: "t1",
  name: "ญี่ปุ่นหน้าหนาว",
  destination: "Tokyo",
  startDate: "2027-04-03",
  endDate: "2027-04-07",
  look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
  phase: "pre-trip",
  group: "upcoming",
  closed: false,
  archived: false,
  isCreator: true,
};
const open = (query: Record<string, string> = {}) =>
  TripSettingsPage({ params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve(query) } as PageProps<"/trips/[tripId]/settings">);
const t = strings.tripLifecycle;

describe("Trip settings (S17)", () => {
  describe("money on a no-pool Trip (SUC-113)", () => {
    const money: TripMoneyView = {
      moneyMode: "log",
      canChangeMode: true,
      isPoolUsed: false,
      budget: { type: "split", satang: 100_000 },
      canChangeBudget: true,
      canSetOwnBudget: false,
      members: [
        { member: { memberId: "m1", displayName: "ต้น", isViewer: true }, satang: 50_000 },
        { member: { memberId: "m2", displayName: "แพร" }, satang: 50_000 },
      ],
    };
    const show = async (view: Partial<TripMoneyView>, query: Record<string, string> = {}) => {
      getTrip.mockResolvedValueOnce(trip);
      tripMoney.mockResolvedValueOnce({ ...money, ...view });
      return render(await open(query));
    };
    const save = async () => {
      moneyAction.mockClear();
      await act(async () => {
        fireEvent.submit(document.querySelector("[role=dialog] form")!);
      });
      return moneyAction.mock.lastCall && Object.fromEntries(moneyAction.mock.lastCall.at(-1) as FormData);
    };

    it("has a row for each choice, and a pool Trip has one only until its pool is used", async () => {
      await show({});
      expect(screen.getByRole("link", { name: /วิธีจัดการเงิน/ }).getAttribute("href")).toBe("/trips/t1/settings?money=1");
      expect(screen.getByRole("link", { name: /^งบ/ }).getAttribute("href")).toBe("/trips/t1/settings?budget=1");
      cleanup();
      await show({ moneyMode: null, budget: null, canChangeBudget: false });
      expect(screen.getByRole("link", { name: /วิธีจัดการเงิน/ })).toBeTruthy();
      expect(screen.queryByRole("link", { name: /^งบ/ })).toBeNull();
      cleanup();
      await show({ moneyMode: null, budget: null, canChangeBudget: false, isPoolUsed: true }, { money: "1" });
      expect(screen.queryByText("วิธีจัดการเงิน")).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("sends the money choice, and says what turning the pool on means", async () => {
      await show({}, { money: "1" });
      expect(screen.queryByText(strings.noPool.settings.poolOnNote)).toBeNull();
      fireEvent.click(screen.getByRole("radio", { name: /เก็บเงินกองกลาง/ }));
      expect(screen.getByText(strings.noPool.settings.poolOnNote)).toBeTruthy();
      expect(await save()).toEqual({ moneyMode: "pool" });
    });

    it("equal parts follow the budget and are not sent; edited ones must add up first", async () => {
      await show({}, { budget: "1" });
      expect((screen.getByLabelText("แพร") as HTMLInputElement).value).toBe("500");
      expect(await save()).toEqual({ type: "split", amount: "1,000" });
      fireEvent.change(screen.getByLabelText("แพร"), { target: { value: "300" } });
      expect(screen.getByText("เหลือให้แบ่งอีก ฿200")).toBeTruthy();
      expect(await save()).toBeUndefined();
      expect(screen.getByText(/ส่วนของทุกคนต้องรวมกันเท่ากับงบ/)).toBeTruthy();
      fireEvent.change(screen.getByLabelText("ต้น"), { target: { value: "700" } });
      expect(screen.getByText("แบ่งครบพอดี")).toBeTruthy();
      expect(await save()).toEqual({ type: "split", amount: "1,000", "part.m1": "700", "part.m2": "300" });
    });

    it("another type drops the parts and says what is cleared", async () => {
      await show({}, { budget: "1" });
      fireEvent.click(screen.getByRole("radio", { name: /งบรวมของทริป/ }));
      expect(screen.getByText(strings.tripMoney.budget.typeChange)).toBeTruthy();
      expect(screen.queryByLabelText("แพร")).toBeNull();
    });
  });

  it("is not found for anyone but the Trip creator", async () => {
    await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
    getTrip.mockResolvedValueOnce({ ...trip, isCreator: false });
    await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
    getTrip.mockResolvedValueOnce({ ...trip, isCreator: false, archived: true });
    await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("starts with the Trip's details, which open the edit screen (SUC-79)", async () => {
    getTrip.mockResolvedValueOnce(trip);
    render(await open());
    const d = strings.trip.details;
    expect(screen.getAllByRole("heading", { level: 2 })[0]?.textContent).toBe(d.section);
    const row = screen.getByRole("link", { name: /ญี่ปุ่นหน้าหนาว/ });
    expect(row.getAttribute("href")).toBe("/trips/t1/details");
    expect(row.textContent).toContain("Tokyo · 3–7 เม.ย.");
    expect(screen.getByText(d.creatorOnly)).toBeTruthy();
    cleanup();

    // A Closed or archived Trip still shows them: the edit screen says why nothing can change.
    for (const state of [{ closed: true, group: "closed" as const }, { archived: true }]) {
      getTrip.mockResolvedValueOnce({ ...trip, ...state });
      render(await open());
      expect(screen.getByRole("link", { name: /ญี่ปุ่นหน้าหนาว/ }).getAttribute("href")).toBe("/trips/t1/details");
      cleanup();
    }
  });

  it("says the Trip's details were saved (SUC-79)", async () => {
    getTrip.mockResolvedValueOnce(trip);
    render(await open({ detailsSaved: "1" }));
    expect(await screen.findByText(strings.trip.details.saved)).toBeTruthy();
  });

  it("opens for a Closed or archived Trip with archive and delete and no look (SUC-46)", async () => {
    for (const state of [{ closed: true, group: "closed" as const }, { archived: true }]) {
      getTrip.mockResolvedValueOnce({ ...trip, ...state });
      render(await open());
      expect(screen.queryByLabelText(strings.createTrip.look.code)).toBeNull();
      expect(screen.getByText(t.settings.delete)).toBeTruthy();
      cleanup();
    }
  });

  it("keeps the LINE group row on a Closed Trip, so it can let the group go (SUC-28); never on an archived one", async () => {
    getTrip.mockResolvedValueOnce({ ...trip, closed: true, group: "closed" });
    render(await open());
    expect(screen.getByRole("link", { name: strings.lineGroup.title }).getAttribute("href")).toBe("/trips/t1/line-group");
    cleanup();
    for (const state of [{ archived: true }, { closed: true, group: "closed" as const, archived: true }]) {
      getTrip.mockResolvedValueOnce({ ...trip, ...state });
      render(await open());
      expect(screen.queryByRole("link", { name: strings.lineGroup.title })).toBeNull();
      cleanup();
    }
  });

  it("offers archive on a live Trip and bring-back on an archived one", async () => {
    getTrip.mockResolvedValueOnce(trip);
    render(await open());
    expect(screen.getByText(t.settings.archive)).toBeTruthy();
    expect(screen.queryByText(t.settings.unarchive)).toBeNull();
    cleanup();

    getTrip.mockResolvedValueOnce({ ...trip, archived: true });
    render(await open());
    expect(screen.getByText(t.settings.unarchive)).toBeTruthy();
  });

  it("opens the archive sheet on ?archive=1, but not for a Trip already archived", async () => {
    getTrip.mockResolvedValueOnce(trip);
    render(await open({ archive: "1" }));
    expect(screen.getByRole("dialog", { name: t.archive.title })).toBeTruthy();
    cleanup();

    getTrip.mockResolvedValueOnce({ ...trip, archived: true });
    render(await open({ archive: "1" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the delete sheet on ?delete=1 with the Trip's real numbers", async () => {
    getTrip.mockResolvedValueOnce(trip);
    render(await open({ delete: "1" }));
    const dialog = screen.getByRole("dialog", { name: t.delete.title });
    expect(dialog.textContent).toContain("4");
    expect(dialog.textContent).toContain("12,500");
    expect(facts).toHaveBeenCalled();
  });

  it("says the Trip was archived or brought back", async () => {
    getTrip.mockResolvedValueOnce({ ...trip, archived: true });
    render(await open({ archived: "1" }));
    expect(await screen.findByText(t.toast.archived)).toBeTruthy();
  });

  it("saves a new code, colour and sticker for the Trip, then goes back to it", async () => {
    getTrip.mockResolvedValueOnce(trip);
    render(await open());
    const code = screen.getByLabelText(strings.createTrip.look.code) as HTMLInputElement;
    expect(code.value).toBe("HND");

    fireEvent.change(code, { target: { value: "NRT" } });
    fireEvent.click(screen.getByRole("radio", { name: "กรมท่า" }));
    fireEvent.click(screen.getByRole("radio", { name: "ฟูจิ" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: strings.trip.settings.save })));

    expect(updateTripLookAction).toHaveBeenCalledWith({
      tripId: "t1",
      look: { code: "NRT", theme: { kind: "preset", id: "navy" }, sticker: "mount_fuji" },
    });
    expect(push).toHaveBeenCalledWith("/trips/t1");
  });

  it("won't save a code that isn't 3 letters, and says when saving failed", async () => {
    getTrip.mockResolvedValueOnce(trip);
    render(await open());
    fireEvent.change(screen.getByLabelText(strings.createTrip.look.code), { target: { value: "N" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: strings.trip.settings.save })));
    expect(screen.getByText(strings.createTrip.errors.code)).toBeTruthy();
    expect(updateTripLookAction).not.toHaveBeenCalled();
    // Focus goes to the code field, where the error is (C-22).
    expect(document.activeElement).toBe(screen.getByLabelText(strings.createTrip.look.code));

    fireEvent.change(screen.getByLabelText(strings.createTrip.look.code), { target: { value: "NRT" } });
    updateTripLookAction.mockResolvedValueOnce({ ok: false, error: "forbidden" });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: strings.trip.settings.save })));
    expect(screen.getByRole("alert").textContent).toContain(strings.trip.settings.failed);
  });

  it("moves focus to the code field when the server turns the code down", async () => {
    getTrip.mockResolvedValueOnce(trip);
    render(await open());
    updateTripLookAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "look.code", code: "invalid" }] } as ActionResult);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: strings.trip.settings.save })));
    const code = screen.getByLabelText(strings.createTrip.look.code);
    expect(code.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(code);
  });

  it("links to ผูกกลุ่ม LINE (SUC-16)", async () => {
    getTrip.mockResolvedValueOnce(trip);
    render(await open());
    expect(screen.getByRole("link", { name: strings.lineGroup.title }).getAttribute("href")).toBe("/trips/t1/line-group");
  });

  it("lets a Trip creator who holds the money change the Trip account, in the Money holder section (SUC-48, SUC-86)", async () => {
    getTrip.mockResolvedValueOnce(trip);
    tripAccount.mockResolvedValueOnce({ method: PHONE_5678 });
    render(await open({ accountChanged: "1" }));
    const row = screen.getByRole("link", { name: /บัญชีทริป/ });
    expect(row.getAttribute("href")).toBe("/trips/t1/promptpay?from=settings");
    // Designer 12329: the same sub-line as on Members, with who pays into it.
    expect(row.textContent).toContain("พร้อมเพย์ ···· 5678 · สมาชิกโอนเงินกองกลางเข้าบัญชีนี้");
    expect(row.querySelector("svg.lucide-landmark")).not.toBeNull();
    expect(screen.getByRole("heading", { name: strings.moneyHolder.title })).toBeTruthy();
    expect(screen.getByText(strings.moneyHolder.note)).toBeTruthy();
    // One way in, and no remove anywhere (designer 12322 point 2).
    expect(screen.queryByText(/ลบบัญชีทริป|ลบ.*บัญชี/)).toBeNull();
    expect(await screen.findByText(strings.receivingAccount.change.toast)).toBeTruthy();
  });

  it("a Trip created with no Trip account yet shows the row as not added, opening the first set; its saved toast has no waiting banner (SUC-86, designer 12322 point 3)", async () => {
    getTrip.mockResolvedValueOnce(trip);
    tripAccount.mockResolvedValueOnce({ method: null });
    render(await open({ accountChanged: "set" }));
    const row = screen.getByRole("link", { name: /บัญชีทริป/ });
    expect(row.getAttribute("href")).toBe("/trips/t1/promptpay?from=settings");
    expect(row.textContent).toContain(strings.moneyHolder.notSet);
    expect(await screen.findByText(strings.receivingAccount.change.toastSet)).toBeTruthy();
    expect(screen.queryByText(strings.receivingAccount.pending.title)).toBeNull();
  });

  it("shows no such row when someone else holds the money", async () => {
    getTrip.mockResolvedValueOnce(trip);
    render(await open());
    expect(screen.queryByRole("link", { name: /บัญชีทริป/ })).toBeNull();
  });

  it("while a new account waits (SUC-62 §4): the banner with cancel, and the row says what it changes to and when", async () => {
    getTrip.mockResolvedValueOnce(trip);
    tripAccount.mockResolvedValueOnce({ method: PHONE_5678 });
    accountStatus.mockResolvedValueOnce({ waiting: {
        last4: "5432",
        oldLast4: "5678",
        effectiveAt: "2027-01-10T19:30:00.000Z",
        requestedAt: "2027-01-10T07:30:00.000Z",
        requestedByName: "แพร",
        holderName: "แพร",
        creatorName: "ต้น",
        holderIsCreator: false,
        canCancel: true,
      }, recent: null });
    render(await open());
    expect(screen.getByText(strings.receivingAccount.pending.title)).toBeTruthy();
    expect(screen.getByRole("button", { name: strings.receivingAccount.pending.cancel })).toBeTruthy();
    expect(screen.getByText("ลงท้าย 5678 · กำลังเปลี่ยนเป็น 5432 เริ่ม 11 ม.ค. 02:30 น.")).toBeTruthy();
  });
});
