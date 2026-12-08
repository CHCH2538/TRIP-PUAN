// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { getStrings } from "@/strings";
import { LanguageSwitch } from "@/components/tp/language-switch";
import { StringsProvider } from "@/strings/client";
import { SignInScene } from "./sign-in-scene";

const s = getStrings().signIn;
const START = "/auth/line/start?returnTo=%2F";

describe("SignInScene (S01, direction C)", () => {
  afterEach(cleanup);

  it("names the app as the heading, with the tagline and the official LINE button", () => {
    render(<SignInScene error={null} startUrl={START} />);
    const name = getStrings().app.name;
    // The heading's name comes from the wordmark's alt plus the screen-reader-only words.
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe(` · ${s.heading}`);
    expect(heading.querySelector("img")?.getAttribute("alt")).toBe(name);
    expect(screen.getByText(s.tagline)).toBeTruthy();
    const button = screen.getByRole("link", { name: s.lineButton });
    expect(button.getAttribute("href")).toBe(START);
    expect(button.className).toContain("bg-line-green");
    expect(screen.getByText(s.privacy)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the brand's wordmark file, not retyped text, named ทริปป่วน", () => {
    render(<SignInScene error={null} startUrl={START} />);
    const wordmark = screen.getByRole("img", { name: getStrings().app.name });
    expect(wordmark.getAttribute("src")).toBe("/brand/trip-puan-wordmark-on-dark.svg");
    expect(wordmark.closest("h1")).toBeTruthy();
  });

  it("shows no place names or airport codes: the screen is not about any one Trip", () => {
    const { container } = render(<SignInScene error={null} startUrl={START} />);
    const text = (container.textContent ?? "").replaceAll("LINE", "");
    expect(text).not.toMatch(/\b[A-Z]{3}\b/);
    expect(text).not.toMatch(/โตเกียว|สนามบิน|ขาออก/);
  });

  it("keeps the boarding pass and blob friends away from screen readers", () => {
    render(<SignInScene error={null} startUrl={START} />);
    expect(screen.getByText(s.passengerValue).closest("[aria-hidden='true']")).toBeTruthy();
  });

  it("cancelled: an info banner, and the button reads 'try again'", () => {
    render(<SignInScene error="cancelled" startUrl={START} />);
    expect(screen.getByText(s.cancelled)).toBeTruthy();
    expect(screen.getByText(s.cancelledHelp)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("link", { name: s.retryButton })).toBeTruthy();
  });

  it("failed: an alert banner, and the button reads 'try again'", () => {
    render(<SignInScene error="failed" startUrl={START} />);
    expect(screen.getByRole("alert").textContent).toContain(s.failed);
    expect(screen.getByText(s.failedHelp)).toBeTruthy();
    expect(screen.getByRole("link", { name: s.retryButton })).toBeTruthy();
  });

  it("puts the language switch in the header, after the tagline and before the LINE button (SUC-30)", () => {
    render(
      <SignInScene error={null} startUrl={START} languageSwitch={<LanguageSwitch current="th" action={() => {}} tone="onDark" />} />,
    );
    const group = screen.getByRole("group", { name: "ภาษา · Language" });
    expect(group.closest("header")).toBeTruthy();
    const tagline = screen.getByText(s.tagline);
    expect(tagline.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const button = screen.getByRole("link", { name: s.lineButton });
    expect(group.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows no switch until dev passes one", () => {
    render(<SignInScene error={null} startUrl={START} />);
    expect(screen.queryByRole("group", { name: "ภาษา · Language" })).toBeNull();
  });

  it("reads in the person's language (SUC-30): English from a tp_locale cookie, before sign-in", () => {
    render(
      <StringsProvider locale="en" strings={getStrings("en")}>
        <SignInScene error="cancelled" startUrl={START} />
      </StringsProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(" · Sign in");
    expect(screen.getByText("Trip money? We'll keep track.")).toBeTruthy();
    expect(screen.getByText("Next Trip")).toBeTruthy();
    expect(screen.getByText("Not signed in yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Try again" })).toBeTruthy();
    expect(screen.getByText("We only see your LINE name and profile picture.")).toBeTruthy();
  });
});
