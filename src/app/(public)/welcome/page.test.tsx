// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getStrings } from "@/strings";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));

const { default: WelcomePage, generateMetadata } = await import("./page");
const t = getStrings().welcome;

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("the landing page, /welcome (launch plan, Dec 2026)", () => {
  it("leads with the pitch and is listable, with its own title", async () => {
    render(await WelcomePage());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.heading);
    expect(screen.getByText(t.lead)).toBeTruthy();
    expect(await generateMetadata()).toEqual({ title: t.pageTitle, description: t.description });
  });

  it("with LINE_ADD_FRIEND_URL set: adds the bot as a friend first, with a QR for a computer, and sign-in second", async () => {
    vi.stubEnv("LINE_ADD_FRIEND_URL", "https://lin.ee/AbCd123");
    render(await WelcomePage());
    const addFriend = screen.getByRole("link", { name: t.addFriend });
    expect(addFriend.getAttribute("href")).toBe("https://lin.ee/AbCd123");
    expect(addFriend.className).toContain("bg-line-green");
    expect(screen.getByRole("link", { name: t.haveTrip }).getAttribute("href")).toBe("/sign-in");
    expect(screen.getByAltText(t.qrAlt).getAttribute("src")).toMatch(/^data:image\/svg\+xml;utf8,/);
    expect(screen.getByText(t.stepAddFriend)).toBeTruthy();
  });

  it("without it (or with anything that isn't a LINE link): sign-in only, no add-friend button and no QR", async () => {
    vi.stubEnv("LINE_ADD_FRIEND_URL", "https://evil.example/x");
    render(await WelcomePage());
    expect(screen.queryByRole("link", { name: t.addFriend })).toBeNull();
    expect(screen.queryByAltText(t.qrAlt)).toBeNull();
    expect(screen.getByRole("link", { name: t.signIn }).getAttribute("href")).toBe("/sign-in");
    // The first step reads the same as the button: one on the button, one in the steps.
    expect(screen.getAllByText(t.stepSignIn)).toHaveLength(2);
  });

  it("says the app never holds money, and links the privacy page", async () => {
    render(await WelcomePage());
    expect(screen.getByText(t.moneyNote)).toBeTruthy();
    expect(screen.getByRole("link", { name: t.privacyLink }).getAttribute("href")).toBe("/privacy");
  });
});
