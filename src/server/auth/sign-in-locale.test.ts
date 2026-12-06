import { beforeEach, describe, expect, it, vi } from "vitest";

// The cookie jar and the prefs write, as settleSignInLocale sees them at sign-in.
const jar = new Map<string, string>();
const set = vi.fn((name: string, value: string) => void jar.set(name, value));
const remove = vi.fn((name: string) => void jar.delete(name));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined), set, delete: remove }),
}));
const saveMyLocale = vi.fn<(secret: string, locale: string) => Promise<void>>(async () => {});
vi.mock("../data/locale-pref", () => ({ saveMyLocale: (secret: string, locale: string) => saveMyLocale(secret, locale) }));

const { settleSignInLocale } = await import("./sign-in-locale");

const session = (savedLocale: "th" | "en" | null) => ({ secret: "a-session-secret", savedLocale });

beforeEach(() => {
  jar.clear();
  set.mockClear();
  remove.mockClear();
  saveMyLocale.mockClear();
});

describe("settleSignInLocale (SUC-30)", () => {
  it("a language picked on Sign in beats the saved one, is saved to their prefs, and the marker goes", async () => {
    jar.set("tp_locale", "en");
    jar.set("tp_locale_chosen", "en");
    await settleSignInLocale(session("th"));
    expect(saveMyLocale).toHaveBeenCalledWith("a-session-secret", "en");
    expect(jar.get("tp_locale")).toBe("en");
    expect(jar.has("tp_locale_chosen")).toBe(false);
  });

  it("with nothing picked on Sign in, the saved language comes back", async () => {
    jar.set("tp_locale", "th");
    await settleSignInLocale(session("en"));
    expect(jar.get("tp_locale")).toBe("en");
    expect(saveMyLocale).not.toHaveBeenCalled();
  });

  it("with nothing picked and nothing saved, the cookie stays as it is", async () => {
    jar.set("tp_locale", "en");
    await settleSignInLocale(session(null));
    expect(set).not.toHaveBeenCalled();
    expect(jar.get("tp_locale")).toBe("en");
    expect(saveMyLocale).not.toHaveBeenCalled();
  });

  it("a marker it doesn't know is cleared and ignored: the saved language comes back", async () => {
    jar.set("tp_locale_chosen", "fr");
    await settleSignInLocale(session("en"));
    expect(jar.has("tp_locale_chosen")).toBe(false);
    expect(jar.get("tp_locale")).toBe("en");
    expect(saveMyLocale).not.toHaveBeenCalled();
  });

  it("if the prefs can't be written, this device still keeps the choice", async () => {
    jar.set("tp_locale_chosen", "en");
    saveMyLocale.mockRejectedValueOnce(new Error("down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await settleSignInLocale(session("th"));
    expect(jar.get("tp_locale")).toBe("en");
    expect(jar.has("tp_locale_chosen")).toBe(false);
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.stringify(log.mock.calls)).not.toContain("a-session-secret");
    log.mockRestore();
  });
});
