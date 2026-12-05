// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import { getStrings } from "@/strings";

const acceptMoneyHolderAction = vi.fn<(input: unknown) => Promise<ActionResult>>();
vi.mock("../actions", () => ({ acceptMoneyHolderAction: (input: unknown) => acceptMoneyHolderAction(input), declineMoneyHolderRequestAction: vi.fn() }));
const { HolderRequest } = await import("./holder-request");

const r = getStrings().members.request;
const reauth = getStrings().reauth;
const REAUTH_HREF = "/auth/line/start?returnTo=%2Ftrips%2Ft1%2Fmembers&fresh=1";

afterEach(cleanup);

describe("HolderRequest: accepting needs a fresh LINE sign-in (SUC-48, SUC-62)", () => {
  const request = { requestedBy: "ต้น", currentHolder: "ต้น" };
  const PASSWORD = "/auth/line/start?returnTo=%2Ftrips%2Ft1%2Fmembers&fresh=password";
  const refuseOnce = async () => {
    acceptMoneyHolderAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "signIn", code: "reauth" }] });
    fireEvent.change(screen.getByLabelText(r.promptPay), { target: { value: "0899991234" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: r.accept })));
  };

  it("on a sign-in too old, on a phone: why (accept Money holder), how, and the one-tap LINE button", async () => {
    render(<HolderRequest tripId="t1" request={request} reauthHref={REAUTH_HREF} />);
    await refuseOnce();
    expect(screen.getByText(reauth.title)).toBeTruthy();
    expect(screen.getByText(reauth.reason.acceptHolder)).toBeTruthy();
    expect(screen.getByText(reauth.how)).toBeTruthy();
    expect(screen.getByRole("link", { name: reauth.button }).getAttribute("href")).toBe(REAUTH_HREF);
    // Not a bad number: the field shows no error.
    expect(screen.queryByText(r.promptPayError)).toBeNull();
  });

  it("back from an unproven one-tap try: the fallback panel straight away, with the password route only", () => {
    render(<HolderRequest tripId="t1" request={request} reauthHref={REAUTH_HREF} notProven={{ panel: "fallback", passwordUrl: PASSWORD }} />);
    expect(screen.getByText(reauth.fallback.title)).toBeTruthy();
    expect(screen.getByText(reauth.fallback.asks)).toBeTruthy();
    expect(screen.getByRole("link", { name: reauth.fallback.button }).getAttribute("href")).toBe(PASSWORD);
    expect(screen.getByRole("button", { name: reauth.fallback.noPassword })).toBeTruthy();
    expect(screen.queryByRole("link", { name: reauth.button })).toBeNull();
  });

  it("on a computer: nothing until an accept is refused, then the desktop panel (QR first, the password route)", async () => {
    render(<HolderRequest tripId="t1" request={request} reauthHref={REAUTH_HREF} notProven={{ panel: "desktop", passwordUrl: PASSWORD }} />);
    expect(screen.queryByText(reauth.desktop.qr)).toBeNull();
    await refuseOnce();
    expect(screen.getByText(reauth.desktop.qr)).toBeTruthy();
    expect(screen.getByRole("link", { name: reauth.desktop.button }).getAttribute("href")).toBe(PASSWORD);
    expect(screen.queryByRole("link", { name: reauth.button })).toBeNull();
  });
});

describe("HolderRequest: PromptPay can't be saved right now (SUC-53)", () => {
  it("says to try again later, not that the number is wrong", async () => {
    acceptMoneyHolderAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "promptPayId", code: "unavailable" }] });
    render(<HolderRequest tripId="t1" request={{ requestedBy: "ต้น", currentHolder: "ต้น" }} reauthHref={REAUTH_HREF} />);
    fireEvent.change(screen.getByLabelText(r.promptPay), { target: { value: "0899991234" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: r.accept })));

    expect(screen.getByText("บันทึกพร้อมเพย์ไม่ได้ตอนนี้ ลองใหม่ภายหลัง")).toBeTruthy();
    expect(screen.queryByText(r.promptPayError)).toBeNull();
  });
});
