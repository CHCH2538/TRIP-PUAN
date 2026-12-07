// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { getStrings } from "@/strings";
import AppError from "@/app/(app)/error";
import { ErrorScreen } from "./error-screen";

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const t = getStrings();

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => value });
}

afterEach(() => {
  cleanup();
  setOnline(true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("ErrorScreen (S20)", () => {
  it("online: says the page failed, in Thai, with retry and a way back to ทริปของฉัน", () => {
    setOnline(true);
    const retry = vi.fn();
    render(<ErrorScreen retry={retry} />);
    expect(screen.getByRole("heading", { level: 1, name: t.errors.failed.title })).toBeTruthy();
    expect(screen.getByText(t.errors.failed.body)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.tp.offline.retry }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: t.errors.toMyTrips }).getAttribute("href")).toBe("/");
  });

  it("offline: the OfflineState, whose one action is retry", () => {
    setOnline(false);
    const retry = vi.fn();
    render(<ErrorScreen retry={retry} />);
    expect(screen.getByRole("heading", { level: 1, name: t.tp.offline.title })).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: t.tp.offline.retry }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("follows the connection as it drops and comes back", () => {
    setOnline(true);
    render(<ErrorScreen retry={() => {}} />);
    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("heading", { level: 1, name: t.tp.offline.title })).toBeTruthy();
    act(() => {
      setOnline(true);
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByRole("heading", { level: 1, name: t.errors.failed.title })).toBeTruthy();
  });

  it("the (app) error boundary logs the error and renders the screen inside main", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("boom");
    render(<AppError error={error} retry={() => {}} />);
    expect(log).toHaveBeenCalledWith(error);
    expect(screen.getByRole("main")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: t.errors.failed.title })).toBeTruthy();
  });

  // SUC-78: a deploy went live while a form was open, so the open page's Server Action is gone.
  it("a submit lost to a new deploy: says the app was updated, and the button loads the page again in full", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    const retry = vi.fn();
    render(<AppError error={new UnrecognizedActionError("Failed to find Server Action")} retry={retry} />);
    // The boundary replaced the whole page, so the notice is the screen: a heading, the body, one button.
    expect(screen.getByRole("heading", { level: 1, name: t.errors.updated.title })).toBeTruthy();
    expect(screen.getByText(t.errors.updated.body)).toBeTruthy();
    expect(screen.queryByText(t.errors.failed.title)).toBeNull();
    // No way back to ทริปของฉัน: that link would keep the old JavaScript, and the next submit would fail the same way.
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    // Next's retry() keeps the old JavaScript too, so the button loads the page in full.
    const button = screen.getByRole("button", { name: t.errors.updated.action });
    fireEvent.click(button);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(retry).not.toHaveBeenCalled();
    // Busy once tapped, so a slow reload doesn't look dead, and a second tap does nothing.
    expect(screen.getByRole("button").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(screen.getByRole("button"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("a form on this page kept what was typed: the body says it comes back after the reload", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.sessionStorage.setItem(`tp-draft:create-trip:${window.location.pathname}`, JSON.stringify({ savedAt: Date.now(), values: { name: "Tokyo" } }));
    try {
      render(<AppError error={new UnrecognizedActionError("Failed to find Server Action")} retry={() => {}} />);
      expect(screen.getByText(t.errors.updated.bodyKept)).toBeTruthy();
      expect(screen.queryByText(t.errors.updated.body)).toBeNull();
    } finally {
      window.sessionStorage.clear();
    }
  });

  it("a draft for another page, or an old one, keeps the plain updated body", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.sessionStorage.setItem("tp-draft:create-trip:/elsewhere", JSON.stringify({ savedAt: Date.now(), values: { name: "Tokyo" } }));
    window.sessionStorage.setItem(`tp-draft:pool-expense:${window.location.pathname}`, JSON.stringify({ savedAt: Date.now() - 11 * 60 * 1000, values: { title: "x" } }));
    try {
      render(<AppError error={new UnrecognizedActionError("Failed to find Server Action")} retry={() => {}} />);
      expect(screen.getByText(t.errors.updated.body)).toBeTruthy();
    } finally {
      window.sessionStorage.clear();
    }
  });

  it("any other thrown error keeps the plain S20 screen", () => {
    render(<ErrorScreen error={new Error("Failed to find Server Action")} retry={() => {}} />);
    expect(screen.getByRole("heading", { level: 1, name: t.errors.failed.title })).toBeTruthy();
    expect(screen.queryByText(t.errors.updated.title)).toBeNull();
  });
});
