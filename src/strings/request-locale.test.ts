import { describe, expect, it, vi } from "vitest";
import { getStrings } from ".";
import { keepTogether } from "./keep-together";
import { FORMER_MEMBER, keptName, shownName } from "@/server/data/member-name";
import { getRawRequestStrings, getRequestStrings, setRequestLocale } from "./use-strings";
import type { Strings } from ".";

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

  it("keeps the catalogue as written for anything saved, compared or sent (getRawRequestStrings)", () => {
    setRequestLocale("th", getStrings("th"));
    expect(getRawRequestStrings()).toBe(getStrings("th"));
    expect(getRawRequestStrings().poolLog.title).toBe("บันทึกกองกลาง");
  });

  it("the data layer's stored-name labels carry no word joiner, even when a label holds a protected term", () => {
    const th = getStrings("th");
    const withTerm = { ...th, account: { ...th.account, formerMember: "กองกลาง" }, poolLog: { ...th.poolLog, history: { ...th.poolLog.history, removedMember: "{name} จากกองกลาง" } } } as Strings;
    setRequestLocale("th", withTerm);
    expect(getRequestStrings().account.formerMember).toContain("\u2060");
    expect(shownName(FORMER_MEMBER)).toBe("กองกลาง");
    expect(keptName("นุ่น")).toBe("นุ่น จากกองกลาง");
  });
});
