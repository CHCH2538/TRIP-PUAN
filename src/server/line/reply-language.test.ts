import { describe, expect, it } from "vitest";
import { getStrings } from "@/strings";
import { botLocale, botStrings, inLanguage } from "./reply-language";

describe("the bot's reply language (SUC-30)", () => {
  it("is Thai outside a reply: group pushes and anything not wrapped", () => {
    expect(botLocale()).toBe("th");
    expect(botStrings()).toBe(getStrings("th"));
  });

  it("is the given language for everything inside one reply, across awaits", async () => {
    const seen = await inLanguage("en", async () => {
      await Promise.resolve();
      return [botLocale(), botStrings().bot.keywords.pool];
    });
    expect(seen).toEqual(["en", getStrings("en").bot.keywords.pool]);
    expect(botLocale()).toBe("th");
  });

  it("keeps two replies handled at once apart", async () => {
    const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const [a, b] = await Promise.all([
      inLanguage("en", async () => {
        await later(5);
        return botLocale();
      }),
      inLanguage("th", async () => {
        await later(1);
        return botLocale();
      }),
    ]);
    expect([a, b]).toEqual(["en", "th"]);
  });
});
