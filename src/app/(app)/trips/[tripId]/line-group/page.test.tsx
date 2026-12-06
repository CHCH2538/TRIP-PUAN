// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import type { GroupLinkView } from "@/server/data/group-links";
import { getStrings } from "@/strings";

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));
vi.mock("@/server/auth/session", () => ({ requireActor: vi.fn(async () => ({ userId: "U1", name: "ต้น" })) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const getGroupLink = vi.fn(async (): Promise<GroupLinkView | null> => null);
vi.mock("@/server/data/group-links", () => ({ getGroupLinkFor: () => getGroupLink() }));
const createCode = vi.fn<(input: unknown) => Promise<ActionResult>>(async () => ({ ok: true, data: undefined }));
const unlink = vi.fn<(input: unknown) => Promise<ActionResult>>(async () => ({ ok: true, data: undefined }));
vi.mock("./actions", () => ({
  createGroupLinkCodeAction: (input: unknown) => createCode(input),
  unlinkGroupAction: (input: unknown) => unlink(input),
}));

const { default: LineGroupPage } = await import("./page");
const t = getStrings().lineGroup;
const open = () => LineGroupPage({ params: Promise.resolve({ tripId: "t1" }) } as PageProps<"/trips/[tripId]/line-group">);

afterEach(cleanup);

describe("ผูกกลุ่ม LINE (SUC-16)", () => {
  it("is not found for anyone but the Trip creator of an open Trip", async () => {
    await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("offers a code when there is none, and asks for one", async () => {
    getGroupLink.mockResolvedValueOnce({ isLinked: false, code: null, closed: false });
    render(await open());
    expect(screen.getByText(t.notLinked)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: t.getCode })));
    expect(createCode).toHaveBeenCalledWith({ tripId: "t1" });
  });

  it("shows the whole message to type, with its expiry time in Bangkok", async () => {
    getGroupLink.mockResolvedValueOnce({ isLinked: false, code: { code: "730215", expiresAt: "2027-01-10T03:10:00.000Z" }, closed: false });
    render(await open());
    expect((screen.getByLabelText(t.message) as HTMLInputElement).value).toBe("ผูกทริป 730215");
    expect(document.body.textContent).toContain("ใช้ได้ถึง 10:10\u00a0น.");
    expect(screen.getByRole("button", { name: t.newCode })).toBeTruthy();
  });

  it("lets the Trip creator unlink a linked group", async () => {
    getGroupLink.mockResolvedValueOnce({ isLinked: true, code: null, closed: false });
    render(await open());
    expect(screen.getByText(t.linked)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: t.unlink })));
    expect(unlink).toHaveBeenCalledWith({ tripId: "t1" });
  });

  it("on a Closed Trip, offers only the unlink: no steps and no code (SUC-28)", async () => {
    getGroupLink.mockResolvedValueOnce({ isLinked: true, code: null, closed: true });
    render(await open());
    expect(screen.getByText(t.linked)).toBeTruthy();
    expect(screen.getByText(t.closedLinkedBody)).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.getCode })).toBeNull();
    expect(screen.queryByText(`2. ${t.step2}`)).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: t.unlink })));
    expect(unlink).toHaveBeenCalledWith({ tripId: "t1" });
  });

  it("on a Closed Trip with no group, says it can't link one", async () => {
    getGroupLink.mockResolvedValueOnce({ isLinked: false, code: null, closed: true });
    render(await open());
    expect(screen.getByText(t.notLinked)).toBeTruthy();
    expect(screen.getByText(t.closedBody)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
