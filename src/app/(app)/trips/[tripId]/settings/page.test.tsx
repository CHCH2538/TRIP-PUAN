// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import type { TripView } from "@/server/data/trips";
import { getStrings } from "@/strings";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";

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
const receivingAccount = vi.fn(async (): Promise<{ kind: "phone"; masked: MaskedPromptPayId; last4: string } | null> => null);
vi.mock("@/server/data/pool-wallets", () => ({ getReceivingAccountFor: () => receivingAccount(), getReceivingAccountStatusFor: () => accountStatus(), getWaitingReceivingAccountFor: async () => null }));
const accountStatus = vi.fn(async (): Promise<{ waiting: object | null; recent: null }> => ({ waiting: null, recent: null }));
const updateTripLookAction = vi.fn<(input: unknown) => Promise<ActionResult>>(async () => ({ ok: true, data: undefined }));
vi.mock("../../actions", () => ({ updateTripLookAction: (input: unknown) => updateTripLookAction(input) }));
const lifecycleAction = vi.fn(async () => ({ ok: true, data: undefined }) as ActionResult);
vi.mock("./actions", () => ({ archiveTripAction: lifecycleAction, unarchiveTripAction: lifecycleAction, deleteTripAction: lifecycleAction }));
const facts = vi.fn(async () => ({ memberCount: 4, poolSatang: 1_250_000, hasOpenBalance: true, hasMoney: true }));
vi.mock("@/server/data/trip-lifecycle", () => ({ getDeleteTripFactsFor: () => facts() }));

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

  it("lets a Trip creator who holds the money change the receiving account (SUC-48)", async () => {
    getTrip.mockResolvedValueOnce(trip);
    receivingAccount.mockResolvedValueOnce({ kind: "phone", masked: "xxx-xxx-5678" as MaskedPromptPayId, last4: "5678" });
    render(await open({ accountChanged: "1" }));
    expect(screen.getByRole("link", { name: /พร้อมเพย์รับเงิน/ }).getAttribute("href")).toBe("/trips/t1/promptpay?from=settings");
    expect(await screen.findByText(strings.receivingAccount.change.toast)).toBeTruthy();
  });

  it("shows no such row when someone else holds the money", async () => {
    getTrip.mockResolvedValueOnce(trip);
    render(await open());
    expect(screen.queryByRole("link", { name: /พร้อมเพย์รับเงิน/ })).toBeNull();
  });

  it("while a new account waits (SUC-62 §4): the banner with cancel, and the row says what it changes to and when", async () => {
    getTrip.mockResolvedValueOnce(trip);
    receivingAccount.mockResolvedValueOnce({ kind: "phone", masked: "xxx-xxx-5678" as MaskedPromptPayId, last4: "5678" });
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
