// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { getStrings } from "@/strings";
import { FreshSignIn, FreshSignInDone } from "./fresh-sign-in";

// The no-password sheet (vaul) needs these in jsdom.
beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);

const t = getStrings().reauth;
const START = "/auth/line/start?returnTo=%2Ftrips%2Fexample%2Fpromptpay";

describe("FreshSignIn", () => {
  it("names the step with a heading and says why, for the receiving account", () => {
    render(<FreshSignIn reason="promptpay" startUrl={START} cancelHref="/trips/example" />);
    const region = screen.getByRole("region", { name: t.title });
    expect(region.querySelector("h2")?.textContent).toBe(t.title);
    expect(screen.getByText(t.reason.promptpay)).toBeTruthy();
    expect(screen.queryByText(t.reason.deleteAccount)).toBeNull();
  });

  it("says why for my own PromptPay", () => {
    render(<FreshSignIn reason="myPromptPay" startUrl={START} cancelHref="/account" />);
    expect(screen.getByText(t.reason.myPromptPay)).toBeTruthy();
    expect(screen.queryByText(t.reason.promptpay)).toBeNull();
  });

  it("says why for deleting the account", () => {
    render(<FreshSignIn reason="deleteAccount" startUrl={START} cancelHref="/account" />);
    expect(screen.getByText(t.reason.deleteAccount)).toBeTruthy();
    expect(screen.queryByText(t.reason.promptpay)).toBeNull();
  });

  it("says why for accepting Money holder (SUC-62)", () => {
    render(<FreshSignIn reason="acceptHolder" startUrl={START} cancelHref="/trips/example/members" />);
    expect(screen.getByText(t.reason.acceptHolder)).toBeTruthy();
  });

  it("one tap: says how it goes, then the LINE button to startUrl, and never mentions email or password", () => {
    render(<FreshSignIn reason="promptpay" startUrl={START} cancelHref="/trips/example" />);
    const line = screen.getByRole("link", { name: t.button });
    expect(line.getAttribute("href")).toBe(START);
    expect(line.className).toContain("bg-line-green");
    const note = document.getElementById(line.getAttribute("aria-describedby") ?? "");
    expect(note?.textContent).toBe(t.how);
    // The how line sits above the button (title → reason → how → button → Cancel).
    expect(note!.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(t.fallback.asks)).toBeNull();
    expect(screen.queryByRole("button", { name: t.fallback.noPassword })).toBeNull();
  });

  it("ignores a second press while LINE opens", () => {
    render(<FreshSignIn reason="promptpay" startUrl={START} cancelHref="/trips/example" />);
    const line = screen.getByRole("link", { name: t.button });
    // jsdom can't follow the link; stop it after the component has seen the press.
    const stay = (event: Event) => event.preventDefault();
    document.addEventListener("click", stay);
    fireEvent.click(line);
    document.removeEventListener("click", stay);
    expect(line.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe(t.busy);
  });

  it("puts Cancel last and sends it to cancelHref", () => {
    render(<FreshSignIn reason="promptpay" startUrl={START} cancelHref="/trips/example?tab=settings" />);
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([t.button, t.cancel]);
    expect(screen.getByRole("link", { name: t.cancel }).getAttribute("href")).toBe("/trips/example?tab=settings");
  });

  it("shows no banner without an error", () => {
    render(<FreshSignIn reason="promptpay" startUrl={START} cancelHref="/" />);
    expect(screen.queryByText(t.cancelled.title)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tells a person who backed out, politely, and keeps the button", () => {
    render(<FreshSignIn reason="promptpay" startUrl={START} cancelHref="/" error="cancelled" />);
    const banner = screen.getByText(t.cancelled.body).closest("[role]");
    expect(banner?.getAttribute("role")).toBe("status");
    expect(banner?.className).toContain("bg-sun");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("link", { name: t.button })).toBeTruthy();
  });

  it("alerts when LINE failed, and keeps the button", () => {
    render(<FreshSignIn reason="deleteAccount" startUrl={START} cancelHref="/" error="failed" />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain(t.failed.title);
    expect(alert.textContent).toContain(t.failed.body);
    expect(alert.className).toContain("bg-tomato");
    expect(screen.getByRole("link", { name: t.button })).toBeTruthy();
  });

  describe("on a phone, after the one-tap try came back unproven (SUC-62 fallback panel)", () => {
    const PASSWORD = "/auth/line/start?returnTo=%2Ftrips%2Fexample%2Fpromptpay&fresh=password";
    const fallback = { panel: "fallback", passwordUrl: PASSWORD } as const;

    it("names it, says what's next, what LINE asks and where to set it, then the password route", () => {
      render(<FreshSignIn reason="promptpay" startUrl={START} cancelHref="/trips/example" notProven={fallback} />);
      expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(t.fallback.title);
      for (const line of [t.fallback.body, t.fallback.asks, t.fallback.where, t.fallback.noPasswordHint]) expect(screen.getByText(line)).toBeTruthy();
      expect(screen.getByRole("link", { name: t.fallback.button }).getAttribute("href")).toBe(PASSWORD);
      // Only the password route: the one-tap button doesn't come back.
      expect(screen.queryByRole("link", { name: t.button })).toBeNull();
      expect(document.querySelector(`a[href="${START}"]`)).toBeNull();
      const order = [t.fallback.body, t.fallback.asks, t.fallback.where, t.fallback.button, t.fallback.noPassword, t.cancel];
      const text = document.body.textContent ?? "";
      expect(order.map((line) => text.indexOf(line))).toEqual([...order.map((line) => text.indexOf(line))].sort((a, b) => a - b));
    });

    it("'no LINE password' opens the sheet: the steps, the computer line, the safety line, the password route and Later", () => {
      render(<FreshSignIn reason="myPromptPay" startUrl={START} cancelHref="/account" notProven={fallback} />);
      fireEvent.click(screen.getByRole("button", { name: t.fallback.noPassword }));
      const sheet = screen.getByRole("dialog", { name: t.fallback.sheet.title });
      for (const step of t.fallback.sheet.steps) expect(sheet.textContent).toContain(step);
      expect(sheet.querySelectorAll("ol > li")).toHaveLength(4);
      expect(sheet.textContent).toContain(t.fallback.sheet.computer);
      expect(sheet.textContent).toContain(t.safety);
      expect(sheet.textContent!.indexOf(t.fallback.sheet.computer)).toBeLessThan(sheet.textContent!.indexOf(t.safety));
      const inSheet = [...sheet.querySelectorAll("a, button")].map((el) => el.textContent);
      expect(inSheet).toContain(t.fallback.button);
      expect(inSheet).toContain(t.fallback.sheet.later);
      expect([...sheet.querySelectorAll("a")].find((a) => a.textContent === t.fallback.button)?.getAttribute("href")).toBe(PASSWORD);
    });
  });

  describe("on a computer (SUC-62 desktop panel, display only)", () => {
    const PASSWORD = "/auth/line/start?returnTo=%2Faccount&fresh=password";
    const desktop = { panel: "desktop", passwordUrl: PASSWORD } as const;

    it("leads with the QR code: reason, qr, qrHow, the button to the password route, orPassword, safety, Cancel", () => {
      render(<FreshSignIn reason="deleteAccount" startUrl={START} cancelHref="/account" notProven={desktop} />);
      expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(t.title);
      expect(screen.getByRole("link", { name: t.desktop.button }).getAttribute("href")).toBe(PASSWORD);
      expect(document.querySelector(`a[href="${START}"]`)).toBeNull();
      const order = [t.reason.deleteAccount, t.desktop.qr, t.desktop.qrHow, t.desktop.button, t.desktop.orPassword, t.safety, t.cancel];
      const text = document.body.textContent ?? "";
      expect(order.every((line) => text.includes(line))).toBe(true);
      expect(order.map((line) => text.indexOf(line))).toEqual([...order.map((line) => text.indexOf(line))].sort((a, b) => a - b));
      expect(screen.queryByRole("button", { name: t.fallback.noPassword })).toBeNull();
    });
  });

  it("hides the icon plate from screen readers", () => {
    const { container } = render(<FreshSignIn reason="promptpay" startUrl={START} cancelHref="/" />);
    const plate = container.querySelector("b");
    expect(plate?.closest("[aria-hidden=true]")).toBeTruthy();
  });
});

describe("FreshSignInDone", () => {
  it("announces the 10 minutes for each step", () => {
    const { rerender } = render(<FreshSignInDone reason="promptpay" />);
    expect(screen.getByRole("status").textContent).toContain(t.done.promptpay);
    rerender(<FreshSignInDone reason="deleteAccount" />);
    expect(screen.getByRole("status").textContent).toContain(t.done.deleteAccount);
  });
});
