// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getStrings } from "@/strings";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));

const { default: PrivacyPage } = await import("./page");
const t = getStrings().privacy;

afterEach(cleanup);

describe("the privacy page, /privacy (launch plan, Dec 2026)", () => {
  it("shows every section with its items, the date and how to get in touch", async () => {
    render(await PrivacyPage());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.heading);
    expect(screen.getByText(t.updated)).toBeTruthy();
    for (const section of t.sections) {
      expect(screen.getByRole("heading", { level: 2, name: section.title })).toBeTruthy();
      for (const item of section.items) expect(screen.getByText(item)).toBeTruthy();
    }
    expect(screen.getByText(t.contact)).toBeTruthy();
    expect(screen.getByRole("link", { name: t.back }).getAttribute("href")).toBe("/welcome");
  });
});
