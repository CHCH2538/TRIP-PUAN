// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import { format, getStrings } from "@/strings";
import { UnverifiedConsent, UnverifiedFreshSignIn, UnverifiedLimit, type UnverifiedConsentProps } from "./unverified-consent";

beforeAll(() => {
  // The Radix tick box measures itself; jsdom has no ResizeObserver.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);

const consent = getStrings().claudeConnection.consent;
const t = consent.unverified;
const HOST = "tripbot.example";
const PATH = "/oauth/client.json";
const ok = vi.fn(async (): Promise<ActionResult> => ({ ok: true, data: undefined }));

const renderIt = (props: Partial<UnverifiedConsentProps> = {}) =>
  render(<UnverifiedConsent host={HOST} path={PATH} returnsToHost={HOST} claimedName="Trip Bot" signedInAs="นุ่น" askedWrite={false} allowAction={ok} denyAction={ok} {...props} />);

const allowButton = () => screen.getByRole("button", { name: t.allow }) as HTMLButtonElement;
/** The design system's Button turns itself off with aria-disabled and type="button", so it submits nothing and keeps focus. */
const isOff = (button: HTMLButtonElement) => button.getAttribute("aria-disabled") === "true" && button.type === "button";
const tick = () => screen.getByRole("checkbox");

describe("UnverifiedConsent (SUC-90)", () => {
  it("warns first, names the app by its host, and shows what it calls itself only small, under the host, marked as its own word", () => {
    const { container } = renderIt();
    expect(screen.getByText(t.bannerTitle)).toBeTruthy();
    expect(screen.getByText(t.bannerBody)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(HOST);
    expect(screen.getByText(format(t.callsItself, { name: "Trip Bot" }))).toBeTruthy();
    expect(container.textContent).toContain(t.ownName);
    // The claimed name is in no heading, no button and no tick label.
    for (const el of [...screen.getAllByRole("heading"), ...screen.getAllByRole("button"), tick()]) expect(el.textContent).not.toContain("Trip Bot");
    expect(screen.getByText("เข้าสู่ระบบอยู่ในชื่อ นุ่น")).toBeTruthy();
    expect(container.textContent).toContain(format(t.privacy, { host: HOST }));
    expect(screen.getByText(t.lifetime)).toBeTruthy();
    expect(container.textContent).toContain(format(t.goesTo, { host: HOST }));
  });

  it("shows the client ID's path small under the host, as text and never as a link, in full", () => {
    const { container } = renderIt();
    const heading = screen.getByRole("heading", { level: 2 });
    const line = heading.nextElementSibling as HTMLElement;
    expect(line.tagName).toBe("P");
    expect(line.textContent).toBe(PATH);
    expect(line.className).toContain("text-small");
    // The path is in no heading, and nothing on the page links to the app.
    expect(heading.textContent).toBe(HOST);
    expect(container.querySelector("a")).toBeNull();
    cleanup();

    // The longest a path can be (a client ID is 512 characters at most), percent-encoded as the server gives it.
    const long = `/${"files/".repeat(82)}%E0%B8%97.json`.padEnd(512, "x");
    expect(long).toHaveLength(512);
    renderIt({ path: long });
    const longLine = screen.getByRole("heading", { level: 2 }).nextElementSibling as HTMLElement;
    // Whole and as given: nothing cut in the middle or at the end, nothing decoded.
    expect(longLine.textContent).toBe(long);
    expect(longLine.className).toContain("[overflow-wrap:anywhere]");
    expect(longLine.className).not.toMatch(/truncate|line-clamp|text-ellipsis/);
    // The page still works under it: the tick and the Allow button are there.
    expect(tick()).toBeTruthy();
    expect(allowButton()).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(HOST);
  });

  it("shows no claimed-name line when the app gave none, and the host still stands", () => {
    const { container } = renderIt({ claimedName: null });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(HOST);
    expect(container.textContent).not.toContain(t.ownName);
  });

  it("shows a long host in full: the whole text is there, wrapping, never cut", () => {
    const long = `${"a".repeat(60)}.${"b".repeat(60)}.xn--bcher-kva.example`;
    renderIt({ host: long, returnsToHost: long });
    const heading = screen.getByRole("heading", { level: 2 });
    expect(heading.textContent).toBe(long);
    expect(heading.className).toContain("[overflow-wrap:anywhere]");
    expect(heading.className).not.toMatch(/truncate|line-clamp|text-ellipsis/);
  });

  it("says what it can read, what it never gets and that it can't change anything, with no write box at all", () => {
    renderIt();
    expect(screen.getByText(t.readTitle)).toBeTruthy();
    for (const key of ["trips", "members", "collections", "balances", "poolLog", "sideExpenses", "settlement"] as const) expect(screen.getByText(consent.read[key])).toBeTruthy();
    expect(screen.getByText(t.never)).toBeTruthy();
    expect(screen.getByText(t.cannot)).toBeTruthy();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(document.querySelector('input[name="write"]')).toBeNull();
    expect(screen.queryByText(t.askedWrite)).toBeNull();
  });

  it("an app that asked for write is told no on the page, and still gets no write box", () => {
    renderIt({ askedWrite: true });
    expect(screen.getByText(t.askedWrite)).toBeTruthy();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(document.querySelector('input[name="write"]')).toBeNull();
  });

  it("the tick is never set for the person: it starts empty, Allow is disabled and the form carries no trust field", () => {
    renderIt();
    expect(tick().getAttribute("aria-checked")).toBe("false");
    expect(isOff(allowButton())).toBe(true);
    expect(document.querySelector('input[name="trust"]')).toBeNull();
    expect(screen.getByText(t.tickFirst)).toBeTruthy();
    // "Don't allow" comes first and works without the tick.
    const deny = screen.getByRole("button", { name: consent.deny }) as HTMLButtonElement;
    expect(deny.type).toBe("submit");
    expect(deny.getAttribute("aria-disabled")).toBeNull();
    expect(deny.compareDocumentPosition(allowButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("ticking it enables Allow and sends trust=on; unticking takes both away again", async () => {
    const allow = vi.fn(async (_s: ActionResult | null, formData: FormData): Promise<ActionResult> => {
      expect([...formData.keys()]).toEqual(["trust"]);
      expect(formData.get("trust")).toBe("on");
      return { ok: true, data: undefined };
    });
    renderIt({ allowAction: allow });
    fireEvent.click(tick());
    expect(tick().getAttribute("aria-checked")).toBe("true");
    expect(allowButton().type).toBe("submit");
    expect(isOff(allowButton())).toBe(false);
    expect(document.querySelector<HTMLInputElement>('input[name="trust"]')?.value).toBe("on");
    fireEvent.click(tick());
    expect(isOff(allowButton())).toBe(true);
    expect(document.querySelector('input[name="trust"]')).toBeNull();
    fireEvent.click(tick());
    await act(async () => {
      fireEvent.click(allowButton());
    });
    await waitFor(() => expect(allow).toHaveBeenCalledTimes(1));
  });

  it("is empty again when the page comes back from the browser's back/forward cache", () => {
    renderIt();
    fireEvent.click(tick());
    expect(isOff(allowButton())).toBe(false);
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    });
    expect(tick().getAttribute("aria-checked")).toBe("false");
    expect(isOff(allowButton())).toBe(true);
    expect(document.querySelector('input[name="trust"]')).toBeNull();
  });

  it("a fresh render is empty whatever happened before (a reload)", () => {
    const first = renderIt();
    fireEvent.click(tick());
    first.unmount();
    renderIt();
    expect(tick().getAttribute("aria-checked")).toBe("false");
    expect(isOff(allowButton())).toBe(true);
  });

  it("pressing Allow without the tick sends nothing", async () => {
    const allow = vi.fn(async (): Promise<ActionResult> => ({ ok: true, data: undefined }));
    renderIt({ allowAction: allow });
    await act(async () => {
      fireEvent.click(allowButton());
    });
    expect(allow).not.toHaveBeenCalled();
  });

  it("shows the server's refusals: the 3-app limit, a missing tick, and the try-later line", async () => {
    const refuse = (code: string, path = "limit") => vi.fn(async (): Promise<ActionResult> => ({ ok: false, error: "invalid", issues: [{ path, code }] }));
    const press = async () => {
      fireEvent.click(tick());
      await act(async () => {
        fireEvent.click(allowButton());
      });
    };
    renderIt({ allowAction: refuse("too_many_unverified") });
    await press();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(t.limitTitle));
    cleanup();
    renderIt({ allowAction: refuse("required", "trust") });
    await press();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(t.tickFirst));
    cleanup();
    renderIt({ allowAction: refuse("rate_limited") });
    await press();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(getStrings().limits.tryLater));
  });
});

describe("UnverifiedLimit (SUC-90): 3 unverified apps already", () => {
  it("has no tick box and no Allow button at all: only Don't allow and the way to the AI apps page", () => {
    const { container } = render(<UnverifiedLimit host={HOST} path={PATH} returnsToHost={HOST} claimedName="Trip Bot" signedInAs="นุ่น" askedWrite={false} denyAction={ok} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(HOST);
    expect(screen.getByText(t.limitTitle)).toBeTruthy();
    expect(screen.getByText(t.limitBody)).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: t.allow })).toBeNull();
    expect(container.textContent).not.toContain(t.allow);
    expect(document.querySelector('input[name="trust"]')).toBeNull();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([consent.deny]);
    expect(screen.getByRole("link", { name: t.openApps }).getAttribute("href")).toBe("/account/claude");
  });
});

describe("UnverifiedFreshSignIn (SUC-90): the LINE sign-in is older than 10 minutes", () => {
  const START = "/auth/line/start?returnTo=%2Foauth%2Fauthorize%3Frequest%3Dar-0&fresh=1";

  it("says why by the app's host, sends the person to LINE by the server's link, and offers no Allow", () => {
    const { container } = render(<UnverifiedFreshSignIn host={HOST} returnsToHost={HOST} startUrl={START} denyAction={ok} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(getStrings().reauth.title);
    expect(container.textContent).toContain(format(t.freshBody, { host: HOST }));
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toContain(START);
    expect(screen.queryByRole("button", { name: t.allow })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("button", { name: format(t.freshDeny, { host: HOST }) })).toBeTruthy();
    // What the app calls itself has no place on this step.
    expect(container.textContent).not.toContain("Trip Bot");
  });
});
