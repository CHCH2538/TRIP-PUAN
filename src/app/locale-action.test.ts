import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const set = vi.fn((name: string, value: string) => void jar.set(name, value));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined), set }),
}));
const refresh = vi.fn();
vi.mock("next/cache", () => ({ refresh: () => refresh() }));
const prefs = { getPrefs: vi.fn(async () => ({ linePictureUrl: "p" })), updatePrefs: vi.fn(async () => ({})) };
const sessionClient = vi.fn((secret: string) => ({ secret }));
vi.mock("@/server/appwrite", () => ({ createSessionClient: (secret: string) => sessionClient(secret) }));
vi.mock("node-appwrite", () => ({ Account: vi.fn(function () { return prefs; }) }));

const { setLocaleAction } = await import("./locale-action");

const form = (locale: string | null) => {
  const data = new FormData();
  if (locale !== null) data.set("locale", locale);
  return data;
};

beforeEach(() => {
  jar.clear();
  set.mockClear();
  prefs.getPrefs.mockClear();
  prefs.updatePrefs.mockClear();
  refresh.mockClear();
});

describe("setLocaleAction", () => {
  it("before sign-in: sets the cookie only, then refreshes", async () => {
    await setLocaleAction(form("en"));
    expect(jar.get("tp_locale")).toBe("en");
    expect(set).toHaveBeenCalledWith("tp_locale", "en", expect.objectContaining({ sameSite: "lax", path: "/", httpOnly: true }));
    expect(prefs.updatePrefs).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("before sign-in: also marks the choice for about 10 minutes, so signing in saves it over the saved one", async () => {
    await setLocaleAction(form("en"));
    expect(set).toHaveBeenCalledWith("tp_locale_chosen", "en", expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 }));
  });

  it("signed in: saves to the person's prefs as them, and sets the cookie (no sign-in marker)", async () => {
    jar.set("tp_session", "secret-1");
    await setLocaleAction(form("en"));
    expect(sessionClient).toHaveBeenCalledWith("secret-1");
    expect(prefs.updatePrefs).toHaveBeenCalledWith({ prefs: { linePictureUrl: "p", locale: "en" } });
    expect(jar.get("tp_locale")).toBe("en");
    expect(jar.has("tp_locale_chosen")).toBe(false);
  });

  it("if Appwrite fails, this device still remembers", async () => {
    jar.set("tp_session", "secret-1");
    prefs.updatePrefs.mockRejectedValueOnce(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await setLocaleAction(form("en"));
    expect(jar.get("tp_locale")).toBe("en");
    expect(refresh).toHaveBeenCalled();
  });

  it.each([null, "", "fr", "EN", "en; Path=/"])("ignores %j: no cookie, no prefs", async (value) => {
    jar.set("tp_session", "secret-1");
    await setLocaleAction(form(value));
    expect(set).not.toHaveBeenCalled();
    expect(prefs.updatePrefs).not.toHaveBeenCalled();
  });
});
