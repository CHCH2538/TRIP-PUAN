// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import { getStrings } from "@/strings";

const acceptMoneyHolderAction = vi.fn<(input: unknown) => Promise<ActionResult>>();
vi.mock("../actions", () => ({ acceptMoneyHolderAction: (input: unknown) => acceptMoneyHolderAction(input), declineMoneyHolderRequestAction: vi.fn() }));
const { HolderRequest } = await import("./holder-request");

const r = getStrings().members.request;
const money = getStrings().createTrip.money;
const confirm = getStrings().myPromptPay.confirm;
const reauth = getStrings().reauth;
const REAUTH_HREF = "/auth/line/start?returnTo=%2Ftrips%2Ft1%2Fmembers&fresh=1";
const NO_QR = async () => {
  throw new Error("no QR in these tests");
};

/** With no Personal account saved, the form opens on a separate account: type one, accept, and confirm it in the read-back sheet. */
async function typeAndAccept(number: string) {
  fireEvent.change(screen.getByLabelText(money.promptPay), { target: { value: number } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: r.accept })));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: confirm.ok })));
}

afterEach(cleanup);

describe("HolderRequest: accepting needs a fresh LINE sign-in (SUC-48, SUC-62)", () => {
  const request = { requestedBy: "ต้น", currentHolder: "ต้น" };
  const PASSWORD = "/auth/line/start?returnTo=%2Ftrips%2Ft1%2Fmembers&fresh=password";
  const refuseOnce = async () => {
    acceptMoneyHolderAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "signIn", code: "reauth" }] });
    await typeAndAccept("0899991234");
  };

  it("on a sign-in too old, on a phone: why (accept Money holder), how, and the one-tap LINE button", async () => {
    render(<HolderRequest tripId="t1" request={request} reauthHref={REAUTH_HREF} readQr={NO_QR} />);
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
    await typeAndAccept("0899991234");

    expect(screen.getByText("บันทึกพร้อมเพย์ไม่ได้ตอนนี้ ลองใหม่ภายหลัง")).toBeTruthy();
    expect(screen.queryByText(r.promptPayError)).toBeNull();
  });
});

describe("HolderRequest: the Trip account is chosen before accepting (SUC-86, designer 12288)", () => {
  const request = { requestedBy: "ต้น", currentHolder: "ต้น" };
  const accept = () => screen.getByRole("button", { name: r.accept });
  const blocked = () => accept().getAttribute("aria-disabled") === "true";

  it("keeps 'ตกลง เป็นคนถือเงิน' disabled until an account is chosen, and says what accepting does", () => {
    render(<HolderRequest tripId="t1" request={request} reauthHref={REAUTH_HREF} readQr={NO_QR} />);
    // No Personal account on file: only the separate account is offered, with its field empty.
    expect(screen.queryByText(money.account.personal)).toBeNull();
    expect(blocked()).toBe(true);
    expect(screen.getByText(r.note)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(money.promptPay), { target: { value: "0899991234" } });
    expect(blocked()).toBe(false);
    fireEvent.change(screen.getByLabelText(money.promptPay), { target: { value: "08999" } });
    expect(blocked()).toBe(true);
  });

  it("'use my Personal account' sends the choice alone, never a number, even after one was typed", async () => {
    acceptMoneyHolderAction.mockResolvedValue({ ok: true, data: undefined } as ActionResult);
    acceptMoneyHolderAction.mockClear();
    render(<HolderRequest tripId="t1" request={request} personalAccount="พร้อมเพย์ ···· 5678" reauthHref={REAUTH_HREF} readQr={NO_QR} />);
    const choice = screen.getByRole("radiogroup", { name: money.account.label });
    // Ticked first, its second line the masked account.
    expect(within(choice).getByRole("radio", { name: new RegExp(`^${money.account.personal}`) }).getAttribute("aria-checked")).toBe("true");
    expect(within(choice).getByText("พร้อมเพย์ ···· 5678")).toBeTruthy();
    fireEvent.click(within(choice).getByRole("radio", { name: new RegExp(`^${money.account.separate}`) }));
    fireEvent.change(screen.getByLabelText(money.promptPay), { target: { value: "0899991234" } });
    fireEvent.click(within(choice).getByRole("radio", { name: new RegExp(`^${money.account.personal}`) }));
    // Nothing typed is read back: a Personal account shows masked, and goes straight in.
    await act(async () => fireEvent.click(accept()));
    expect(acceptMoneyHolderAction).toHaveBeenCalledTimes(1);
    expect(acceptMoneyHolderAction).toHaveBeenCalledWith({ tripId: "t1", tripAccount: "personal" });
  });

  it("a typed separate account is read back in full first, and only the confirm sends it", async () => {
    acceptMoneyHolderAction.mockResolvedValue({ ok: true, data: undefined } as ActionResult);
    acceptMoneyHolderAction.mockClear();
    render(<HolderRequest tripId="t1" request={request} reauthHref={REAUTH_HREF} readQr={NO_QR} />);
    fireEvent.change(screen.getByLabelText(money.promptPay), { target: { value: "0899991234" } });
    await act(async () => fireEvent.click(accept()));
    const sheet = screen.getByRole("dialog", { name: confirm.title });
    expect(within(sheet).getByText("0899991234")).toBeTruthy();
    expect(acceptMoneyHolderAction).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(within(sheet).getByRole("button", { name: confirm.ok })));
    expect(acceptMoneyHolderAction).toHaveBeenCalledWith({ tripId: "t1", tripAccount: "separate", promptPayId: "0899991234" });
  });

  it("drops the Personal option when the server says it was removed meanwhile, and asks for a separate account", async () => {
    acceptMoneyHolderAction.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "tripAccount", code: "no_personal" }] });
    render(<HolderRequest tripId="t1" request={request} personalAccount="พร้อมเพย์ ···· 5678" reauthHref={REAUTH_HREF} readQr={NO_QR} />);
    await act(async () => fireEvent.click(accept()));
    expect(screen.queryByText(money.account.personal)).toBeNull();
    expect(screen.getByText(r.promptPayError)).toBeTruthy();
    expect(blocked()).toBe(true);
  });
});
