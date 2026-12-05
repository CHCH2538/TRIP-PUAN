// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LanguageSwitch } from "./language-switch";

afterEach(cleanup);

describe("LanguageSwitch (SUC-30)", () => {
  it("names the group in both languages and each language in its own", () => {
    render(<LanguageSwitch current="th" action={() => {}} />);
    const group = screen.getByRole("group", { name: "ภาษา · Language" });
    const thai = screen.getByRole("button", { name: "ไทย" });
    const english = screen.getByRole("button", { name: "English" });
    expect(group.contains(thai)).toBe(true);
    expect(thai.getAttribute("lang")).toBe("th");
    expect(english.getAttribute("lang")).toBe("en");
  });

  it("marks the current language and sends the chosen one as `locale`", () => {
    render(<LanguageSwitch current="en" action={() => {}} />);
    const english = screen.getByRole("button", { name: "English" });
    expect(english.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "ไทย" }).getAttribute("aria-pressed")).toBe("false");
    expect(english.getAttribute("type")).toBe("submit");
    expect(english.getAttribute("name")).toBe("locale");
    expect(english.getAttribute("value")).toBe("en");
  });

  it("gives each language a 44px target, with a gap between the two (SUC-73)", () => {
    render(<LanguageSwitch current="th" action={() => {}} />);
    const thai = screen.getByRole("button", { name: "ไทย" });
    expect(thai.className).toContain("min-h-11");
    expect(thai.parentElement!.className).toContain("gap-1");
  });

  it("on a dark backdrop:cream outline and text, the current one cream with navy text, a sun focus ring", () => {
    render(<LanguageSwitch current="th" action={() => {}} tone="onDark" />);
    const thai = screen.getByRole("button", { name: "ไทย" });
    const english = screen.getByRole("button", { name: "English" });
    expect(thai.className).toContain("bg-cream");
    expect(thai.className).toContain("text-navy");
    expect(english.className).toContain("text-cream");
    expect(english.className).toContain("focus-visible:outline-sun");
    expect(english.className).not.toContain("text-ink");
    expect(english.parentElement!.className).toContain("border-cream");
  });
});
