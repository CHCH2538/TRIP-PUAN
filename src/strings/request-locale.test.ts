import { describe, expect, it, vi } from "vitest";
import { getStrings } from ".";
import { keepTogether } from "./keep-together";
import { getRequestStrings, setRequestLocale } from "./use-strings";

// React's client build runs React.cache's function every call; a server render shares one result per request.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: <T>(fn: () => T) => {
    let value: T | undefined;
    return () => (value ??= fn());
  },
}));

describe("setRequestLocale (SUC-99)", () => {
  it("hands server components the Thai text with glossary terms kept whole", () => {
    setRequestLocale("th", getStrings("th"));
    const title = getRequestStrings().poolLog.title;
    expect(title).toBe(keepTogether(getStrings("th").poolLog.title));
    expect(title).not.toBe(getStrings("th").poolLog.title);
  });
});
