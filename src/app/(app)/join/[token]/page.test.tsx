// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { JoinPreview } from "@/server/data/members";
import type { TripLook } from "@/server/data/trips";
import { getStrings } from "@/strings";

const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url), useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/auth/session", () => ({ requireActor: vi.fn(async () => ({ userId: "U1", name: "กาย" })) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const joinTripAction = vi.fn();
vi.mock("./actions", () => ({ joinTripAction: (input: unknown) => joinTripAction(input) }));
const preview = vi.fn(async (): Promise<JoinPreview> => ({ state: "invalid" }));
vi.mock("@/server/data/members", () => ({ getJoinPreview: () => preview() }));

const { default: JoinPage } = await import("./page");
const t = getStrings().members.join;
const props = { params: Promise.resolve({ token: "A".repeat(32) }) } as PageProps<"/join/[token]">;
const trip = {
  name: "ญี่ปุ่น",
  destination: "Tokyo",
  startDate: "2027-04-03",
  endDate: "2027-04-07",
  look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" } as TripLook,
};

afterEach(cleanup);

describe("Join page (S05)", () => {
  it("says the link is dead and offers my Trips", async () => {
    render(await JoinPage(props));
    expect(screen.getByRole("heading", { name: t.invalidTitle })).toBeTruthy();
    expect(screen.getByRole("link", { name: t.toMyTrips })).toHaveProperty("href", expect.stringMatching(/\/$/));
  });

  it("sends a Member straight to the Trip home", async () => {
    preview.mockResolvedValueOnce({ state: "member", tripId: "t1" });
    await expect(JoinPage(props)).rejects.toThrow("redirect /trips/t1");
  });

  it("previews the Trip with one Join button", async () => {
    preview.mockResolvedValueOnce({ state: "open", trip, inviterName: "ต้น", memberNames: ["ต้น", "แพร"], unclaimed: [] });
    render(await JoinPage(props));
    expect(screen.getByText("ต้นชวนเข้าทริปนี้")).toBeTruthy();
    expect(screen.getByText("สมาชิกตอนนี้ 2 คน")).toBeTruthy();
    expect(screen.getByRole("button", { name: t.join })).toBeTruthy();
  });

  it("SUC-113: on a no-pool Trip, says what they will see without the pool", async () => {
    const open = { state: "open" as const, trip, inviterName: "ต้น", memberNames: ["ต้น"], unclaimed: [] };
    preview.mockResolvedValueOnce({ ...open, isNoPool: true });
    render(await JoinPage(props));
    expect(screen.getByText(getStrings().noPool.join)).toBeTruthy();
    expect(screen.queryByText(t.whatYouSee)).toBeNull();
  });

  it("offers unclaimed names, with joining as someone new chosen by default", async () => {
    preview.mockResolvedValueOnce({ state: "open", trip, inviterName: "ต้น", memberNames: ["ต้น", "จูน"], unclaimed: [{ id: "m3", name: "จูน", hasMoneyRecorded: false }] });
    render(await JoinPage(props));
    expect(screen.getByRole("radio", { name: /จูน/ }).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("radio", { name: new RegExp(t.newPerson) }).getAttribute("aria-checked")).toBe("true");
  });

  it("says under each name who added it and whether money is recorded, without the amount (A-32)", async () => {
    preview.mockResolvedValueOnce({
      state: "open",
      trip,
      inviterName: "ต้น",
      memberNames: ["ต้น", "จูน", "เอ็ม"],
      unclaimed: [
        { id: "m3", name: "จูน", hasMoneyRecorded: true },
        { id: "m4", name: "เอ็ม", hasMoneyRecorded: false },
      ],
    });
    render(await JoinPage(props));
    expect(screen.getByRole("radio", { name: /จูน/ }).textContent).toContain("ต้นใส่ชื่อไว้ · มีรายการเงินแล้ว");
    expect(screen.getByRole("radio", { name: /เอ็ม/ }).textContent).toContain("ต้นใส่ชื่อไว้");
    expect(screen.getByRole("radio", { name: /เอ็ม/ }).textContent).not.toContain("มีรายการเงิน");
  });

  it("refuses an archived Trip's link with its own screen (SUC-46)", async () => {
    preview.mockResolvedValueOnce({ state: "archived", tripName: "ญี่ปุ่น" });
    render(await JoinPage(props));
    const archived = getStrings().tripLifecycle.join;
    expect(screen.getByRole("heading", { name: archived.archivedTitle })).toBeTruthy();
    expect(screen.getByText(archived.archivedBody)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says a claim waits for the Trip creator's OK", async () => {
    preview.mockResolvedValueOnce({ state: "claim-pending", tripName: "ญี่ปุ่น", memberName: "จูน" });
    render(await JoinPage(props));
    expect(screen.getByRole("heading", { name: t.pendingTitle })).toBeTruthy();
    expect(screen.getByText(/คุณเลือกเป็นจูน.*จะเข้าร่วมทริป “ญี่ปุ่น” ได้เมื่อคนสร้างทริปตกลง/)).toBeTruthy();
  });

  it("says so when someone else took the name first", async () => {
    preview.mockResolvedValueOnce({ state: "open", trip, inviterName: "ต้น", memberNames: ["ต้น", "จูน"], unclaimed: [{ id: "m3", name: "จูน", hasMoneyRecorded: false }] });
    joinTripAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "claimMemberId", code: "already_claimed" }] });
    render(await JoinPage(props));
    fireEvent.click(screen.getByRole("radio", { name: /จูน/ }));
    fireEvent.click(screen.getByRole("button", { name: "เข้าร่วมเป็นจูน" }));
    expect((await screen.findByRole("alert")).textContent).toContain(t.claimTaken);
    expect(joinTripAction).toHaveBeenCalledWith({ token: "A".repeat(32), claimMemberId: "m3" });
  });
});
