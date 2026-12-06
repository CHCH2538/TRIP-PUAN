import { describe, expect, it, vi } from "vitest";
import { readLocalePref, saveLocalePref } from "./locale-pref";

const account = (prefs: Record<string, unknown>) => ({
  getPrefs: vi.fn(async () => prefs),
  updatePrefs: vi.fn(async () => ({})),
});

describe("saveLocalePref", () => {
  it("adds the locale and keeps the other prefs", async () => {
    const api = account({ linePictureUrl: "https://profile.line-scdn.net/x" });
    await saveLocalePref(api, "en");
    expect(api.updatePrefs).toHaveBeenCalledWith({ prefs: { linePictureUrl: "https://profile.line-scdn.net/x", locale: "en" } });
  });

  it("replaces an earlier choice", async () => {
    const api = account({ locale: "en" });
    await saveLocalePref(api, "th");
    expect(api.updatePrefs).toHaveBeenCalledWith({ prefs: { locale: "th" } });
  });

  it("writes nothing when it is already saved", async () => {
    const api = account({ locale: "th" });
    await saveLocalePref(api, "th");
    expect(api.updatePrefs).not.toHaveBeenCalled();
  });
});

describe("readLocalePref (the bot's reply language, SUC-30)", () => {
  const LINE_ID = "U0123456789abcdef0123456789abcdef";
  const users = (prefs: Record<string, unknown> | Error) => ({
    getPrefs: vi.fn(async () => {
      if (prefs instanceof Error) throw prefs;
      return prefs;
    }),
  });

  it("reads the person's saved language", async () => {
    const api = users({ locale: "en", linePictureUrl: "x" });
    await expect(readLocalePref(api, LINE_ID)).resolves.toBe("en");
    expect(api.getPrefs).toHaveBeenCalledWith({ userId: LINE_ID });
  });

  it("is Thai when nothing, or something unknown, is saved", async () => {
    await expect(readLocalePref(users({}), LINE_ID)).resolves.toBe("th");
    await expect(readLocalePref(users({ locale: "fr" }), LINE_ID)).resolves.toBe("th");
  });

  it("is Thai when Appwrite can't be read, so the bot still answers", async () => {
    await expect(readLocalePref(users(new Error("down")), LINE_ID)).resolves.toBe("th");
  });
});
