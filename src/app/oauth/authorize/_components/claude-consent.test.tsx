// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import { format, getStrings } from "@/strings";
import { ClaudeConsent, type ClaudeConsentProps } from "./claude-consent";
import { ClaudeConsentError } from "./claude-consent-error";

beforeAll(() => {
  // The Radix tick box measures itself; jsdom has no ResizeObserver.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);

const t = getStrings().claudeConnection.consent;
const noop = vi.fn(async (): Promise<ActionResult> => ({ ok: true, data: undefined }));

const renderIt = (props: Partial<ClaudeConsentProps> = {}) =>
  render(
    <ClaudeConsent
      client={{ name: "Claude", host: "claude.ai" }}
      signedInAs="นุ่น"
      loopback={false}
      returnsToHost="claude.ai"
      asksWrite={false}
      allowAction={noop}
      denyAction={noop}
      {...props}
    />,
  );

describe("ClaudeConsent (SUC-29)", () => {
  it("names the app with its host, who is signed in, what it sees and never sees, and the PDPA line", () => {
    renderIt();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(format(t.title, { name: "Claude" }));
    expect(screen.getByText("จาก claude.ai")).toBeTruthy();
    expect(screen.getByText("เข้าสู่ระบบอยู่ในชื่อ นุ่น")).toBeTruthy();
    for (const line of Object.values(t.read)) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByText(t.hidden)).toBeTruthy();
    for (const line of Object.values(t.cannot)) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByText(format(t.privacy, { name: "Claude" }))).toBeTruthy();
    expect(screen.getByText("ทำผ่าน Claude ไม่ได้")).toBeTruthy();
    expect(screen.getByText("เสร็จแล้วจะกลับไปที่ claude.ai")).toBeTruthy();
    expect(screen.getByRole("link", { name: t.manage }).getAttribute("href")).toBe("/account/claude");
  });

  it("names ChatGPT the same way: our name for it, its host, and no word about Claude (SUC-90)", () => {
    const { container } = renderIt({ client: { name: "ChatGPT", host: "chatgpt.com" }, returnsToHost: "chatgpt.com", asksWrite: true });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("ให้ ChatGPT เข้า\u2060ถึงทริปของคุณไหม");
    expect(screen.getByText("จาก chatgpt.com")).toBeTruthy();
    expect(screen.getByText(format(t.privacy, { name: "ChatGPT" }))).toBeTruthy();
    expect(screen.getByText(format(t.writeSub, { name: "ChatGPT" }))).toBeTruthy();
    expect(container.textContent).not.toContain("Claude");
  });

  it("offers no write box unless write is asked for, and then says the app can't change anything", () => {
    renderIt();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText(format(t.writeSub, { name: "Claude" }))).toBeNull();
    expect(screen.getByText(t.cannotReadOnly)).toBeTruthy();
    cleanup();
    renderIt({ asksWrite: true });
    expect(screen.queryByText(t.cannotReadOnly)).toBeNull();
  });

  it("sends write=on with Allow only once the box is ticked, wherever the box sits", () => {
    renderIt({ asksWrite: true });
    const box = screen.getByRole("checkbox");
    expect(box.getAttribute("aria-checked")).toBe("false");
    const allowForm = screen.getByRole("button", { name: t.allow }).closest("form")!;
    expect(new FormData(allowForm).get("write")).toBeNull();
    fireEvent.click(box);
    expect(new FormData(allowForm).get("write")).toBe("on");
    const denyForm = screen.getByRole("button", { name: t.deny }).closest("form")!;
    expect([...new FormData(denyForm).keys()]).toEqual([]);
  });

  it("shows the loopback Banner only for a redirect to this computer", () => {
    renderIt();
    expect(screen.queryByText(t.loopback)).toBeNull();
    cleanup();
    renderIt({ loopback: true });
    expect(screen.getByText(t.loopback)).toBeTruthy();
  });

  it("puts an error above the buttons; a rate limit reads as the shared try-later line", () => {
    renderIt({ error: "rateLimited" });
    expect(screen.getByRole("alert").textContent).toBe(getStrings().limits.tryLater);
    cleanup();
    renderIt({ error: "tooMany" });
    expect(screen.getByRole("alert").textContent).toBe(t.tooMany);
  });
});

describe("ClaudeConsentError (SUC-29)", () => {
  it("refused names no app and has no link and no button at all (SUC-90): no way on, and none back to the client", () => {
    const { container } = render(<ClaudeConsentError kind="refused" />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("แอปนี้เชื่อมกับทริปป่วนไม่ได้");
    expect(container.textContent).not.toContain("Claude");
    expect(screen.queryAllByRole("link")).toEqual([]);
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("invalid is the screen's h1 with one way on, to My Trips, and no link back to the client", () => {
    render(<ClaudeConsentError kind="invalid" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.invalid.title);
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/"]);
  });
});
