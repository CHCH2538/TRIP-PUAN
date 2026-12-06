import { describe, expect, it } from "vitest";
import { locales } from "@/strings";
import { FORMER_MEMBER, keptName, shownName } from "./member-name";

// SUC-54: a deleted account leaves a marker, never a name; it reads in the reader's language.

describe("shownName", () => {
  it("shows a deleted account's Member as the former-member label, in Thai and in English", () => {
    expect(shownName(FORMER_MEMBER, locales.th)).toBe("อดีตสมาชิก");
    expect(shownName(FORMER_MEMBER, locales.en)).toBe("Former member");
  });

  it("is Thai outside a page render (LINE groups, the bot, jobs)", () => {
    expect(shownName(FORMER_MEMBER)).toBe("อดีตสมาชิก");
  });

  it("leaves every other name as it is, even one that reads like the label", () => {
    expect(shownName("แพร", locales.en)).toBe("แพร");
    expect(shownName("อดีตสมาชิก", locales.en)).toBe("อดีตสมาชิก");
  });

  it("is never itself a name anyone would have", () => {
    expect(FORMER_MEMBER).not.toBe(locales.th.account.formerMember);
    expect(FORMER_MEMBER).not.toBe(locales.en.account.formerMember);
  });
});

describe("keptName: the name a record kept for a Member no longer in the Trip", () => {
  it("marks a removed Member as left; a deleted account is just the label", () => {
    expect(keptName("แพร", locales.th)).toBe("แพร (ออกจากทริปแล้ว)");
    expect(keptName("แพร", locales.en)).toBe("แพร (left the Trip)");
    expect(keptName(FORMER_MEMBER, locales.th)).toBe("อดีตสมาชิก");
    expect(keptName(FORMER_MEMBER, locales.en)).toBe("Former member");
  });
});
