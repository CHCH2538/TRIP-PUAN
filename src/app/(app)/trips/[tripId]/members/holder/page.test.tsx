// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MembersPage as MembersData, MemberView } from "@/server/data/members";
import { getStrings } from "@/strings";

const notFound = vi.fn();
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));
vi.mock("@/server/auth/session", () => ({ requireActor: vi.fn(async () => ({ userId: "U1", name: "ต้น" })) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const listMembers = vi.fn(async (): Promise<MembersData | null> => null);
vi.mock("@/server/data/members", () => ({ listMembersFor: () => listMembers() }));

const { default: PickMoneyHolderPage } = await import("./page");
const t = getStrings().members;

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
const data = (overrides: Partial<MembersData> = {}): MembersData => ({
  phase: "trip",
  isViewerCreator: true,
  isMoneyHolderLocked: false,
  closed: false,
  members: [
    member({ id: "m1", name: "ต้น", isCreator: true, isMe: true, isMoneyHolder: true }),
    member({ id: "m2", name: "แพร" }),
    member({ id: "m3", name: "จูน", isNameOnly: true }),
    member({ id: "m4", name: "บีม", isPendingMoneyHolder: true }),
    member({ id: "m5", name: "นุ่น", isLeft: true }),
  ],
  pendingClaims: [],
  ...overrides,
});
const props = { params: Promise.resolve({ tripId: "t1" }) } as PageProps<"/trips/[tripId]/members/holder">;

afterEach(() => {
  cleanup();
  notFound.mockClear();
});

describe("Choose Money holder (SUC-86, designer 12288)", () => {
  it("gives the Trip creator themselves, and a row per Member who can be asked", async () => {
    listMembers.mockResolvedValueOnce(data());
    render(await PickMoneyHolderPage(props));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.pick.title);
    expect(screen.getByText(t.pick.lead)).toBeTruthy();
    // "ฉันถือเอง": on to the Trip account.
    const me = screen.getByRole("link", { name: new RegExp(t.pick.me) });
    expect(me.getAttribute("href")).toBe("/trips/t1/promptpay");
    expect(me.textContent).toContain(t.pick.meSub);
    // A friend who joined with LINE: today's ask, in the Members screen's sheet.
    const prae = screen.getByRole("link", { name: /แพร/ });
    expect(prae.getAttribute("href")).toBe("/trips/t1/members?member=m2&step=holder");
    expect(prae.textContent).toContain(t.pick.friendSub);
    // Someone already asked: the sheet where the request is cancelled.
    expect(screen.getByRole("link", { name: /บีม/ }).getAttribute("href")).toBe("/trips/t1/members?member=m4&step=actions");
    // Not the Trip creator's own row twice, and not a Member who left.
    expect(screen.queryByRole("link", { name: /นุ่น/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^ต้น/ })).toBeNull();
  });

  it("a Name-only Member has no link and says why, in the designer's words", async () => {
    listMembers.mockResolvedValueOnce(data());
    render(await PickMoneyHolderPage(props));
    expect(screen.queryByRole("link", { name: /จูน/ })).toBeNull();
    expect(screen.getByText(t.sheet.holderNeedsLine)).toBeTruthy();
  });

  it("doesn't offer 'I'll hold it' to a Trip creator who doesn't hold the role", async () => {
    const page = data();
    page.members[0] = member({ id: "m1", name: "ต้น", isCreator: true, isMe: true });
    page.members[1] = member({ id: "m2", name: "แพร", isMoneyHolder: true });
    listMembers.mockResolvedValueOnce(page);
    render(await PickMoneyHolderPage(props));
    expect(screen.queryByRole("link", { name: new RegExp(t.pick.me) })).toBeNull();
    expect(within(screen.getByRole("main")).queryByRole("link", { name: /แพร/ })).toBeNull();
  });

  it("is not found for a Member, a Closed Trip, a locked Money holder, or a Trip they can't see", async () => {
    for (const page of [data({ isViewerCreator: false }), data({ closed: true }), data({ isMoneyHolderLocked: true }), null]) {
      listMembers.mockResolvedValueOnce(page);
      notFound.mockClear();
      await PickMoneyHolderPage(props).catch(() => null);
      expect(notFound).toHaveBeenCalled();
    }
  });
});
