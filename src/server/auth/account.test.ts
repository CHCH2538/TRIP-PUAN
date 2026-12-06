import { AppwriteException } from "node-appwrite";
import { describe, expect, it, vi, type Mock } from "vitest";
import { findLineActor, LineAccountConflictError, signInLineProfile, type AccountUsersApi, type AppwriteAccount } from "./account";
import { FORMER_MEMBER } from "../data/member-name";

const profile = { lineUserId: "U0123456789abcdef0123456789abcdef", displayName: "แพร", pictureUrl: "https://profile.line-scdn.net/p" };

type FakeUsers = { [K in keyof AccountUsersApi]: Mock<AccountUsersApi[K]> };

function account(overrides: Partial<AppwriteAccount> = {}): AppwriteAccount {
  return {
    $id: profile.lineUserId,
    name: "แพร",
    prefs: { linePictureUrl: profile.pictureUrl },
    labels: ["line"],
    email: "",
    phone: "",
    passwordUpdate: "",
    ...overrides,
  };
}

const notFound = () => new AppwriteException("User not found", 404, "user_not_found");

function fakeUsers(existing: AppwriteAccount | null): FakeUsers {
  return {
    get: vi.fn(async () => {
      if (!existing) throw notFound();
      return existing;
    }),
    create: vi.fn(async ({ userId, name }) => account({ $id: userId, name: name ?? "", prefs: {}, labels: [] })),
    updateLabels: vi.fn(async () => ({})),
    updateName: vi.fn(async () => ({})),
    updatePrefs: vi.fn(async () => ({})),
    createSession: vi.fn(async () => ({ $id: "session-id", secret: "session-secret", expire: "2027-01-01T00:00:00.000+00:00" })),
  };
}

describe("signInLineProfile", () => {
  it("creates an account keyed on the LINE user ID and marks it as a LINE account", async () => {
    const users = fakeUsers(null);
    const session = await signInLineProfile(profile, users);

    expect(users.create).toHaveBeenCalledWith({ userId: profile.lineUserId, name: "แพร" });
    expect(users.updateLabels).toHaveBeenCalledWith({ userId: profile.lineUserId, labels: ["line"] });
    expect(users.updatePrefs).toHaveBeenCalledWith({ userId: profile.lineUserId, prefs: { linePictureUrl: profile.pictureUrl } });
    expect(users.createSession).toHaveBeenCalledWith({ userId: profile.lineUserId });
    expect(session).toEqual({ id: "session-id", secret: "session-secret", expiresAt: new Date("2027-01-01T00:00:00.000Z"), savedLocale: null });
  });

  it("returns the language the person saved (SUC-30), and null for none or one it doesn't know", async () => {
    const saved = (prefs: Record<string, unknown>) => signInLineProfile(profile, fakeUsers(account({ prefs })));
    expect((await saved({ linePictureUrl: profile.pictureUrl, locale: "en" })).savedLocale).toBe("en");
    expect((await saved({ linePictureUrl: profile.pictureUrl, locale: "th" })).savedLocale).toBe("th");
    expect((await saved({ linePictureUrl: profile.pictureUrl })).savedLocale).toBeNull();
    expect((await saved({ linePictureUrl: profile.pictureUrl, locale: "en-US" })).savedLocale).toBeNull();
  });

  it("refreshes the name and picture of a returning LINE account, keeping other prefs", async () => {
    const users = fakeUsers(account({ name: "ชื่อเก่า", prefs: { theme: "dark", linePictureUrl: "https://old" } }));
    await signInLineProfile(profile, users);

    expect(users.create).not.toHaveBeenCalled();
    expect(users.updateLabels).not.toHaveBeenCalled();
    expect(users.updateName).toHaveBeenCalledWith({ userId: profile.lineUserId, name: "แพร" });
    expect(users.updatePrefs).toHaveBeenCalledWith({
      userId: profile.lineUserId,
      prefs: { theme: "dark", linePictureUrl: profile.pictureUrl },
    });
  });

  it("skips writes when nothing changed", async () => {
    const users = fakeUsers(account());
    await signInLineProfile(profile, users);
    expect(users.updateName).not.toHaveBeenCalled();
    expect(users.updatePrefs).not.toHaveBeenCalled();
  });

  describe("refuses an account someone else created first (pre-hijack)", () => {
    it.each([
      ["no LINE label (made through another sign-up method)", account({ labels: [] })],
      ["an email on it", account({ email: "attacker@example.com" })],
      ["a phone on it", account({ phone: "+66800000000" })],
      ["a password set on it", account({ passwordUpdate: "2026-12-01T00:00:00.000+00:00" })],
    ])("%s", async (_case, existing) => {
      const users = fakeUsers(existing);
      await expect(signInLineProfile(profile, users)).rejects.toBeInstanceOf(LineAccountConflictError);
      expect(users.createSession).not.toHaveBeenCalled();
      expect(users.updateName).not.toHaveBeenCalled();
      expect(users.updatePrefs).not.toHaveBeenCalled();
    });

    it("when the ID is taken between our lookup and create (409), re-reads and applies the same check", async () => {
      const users = fakeUsers(null);
      users.create.mockRejectedValueOnce(new AppwriteException("exists", 409, "user_already_exists"));
      users.get.mockRejectedValueOnce(notFound()).mockResolvedValueOnce(account({ labels: [], passwordUpdate: "2026-12-01" }));

      await expect(signInLineProfile(profile, users)).rejects.toBeInstanceOf(LineAccountConflictError);
      expect(users.updateLabels).not.toHaveBeenCalled();
      expect(users.createSession).not.toHaveBeenCalled();
    });
  });

  it("retries the label once if Appwrite fails the first time", async () => {
    const users = fakeUsers(null);
    users.updateLabels.mockRejectedValueOnce(new AppwriteException("busy", 503, "general_unknown"));
    await signInLineProfile(profile, users);
    expect(users.updateLabels).toHaveBeenCalledTimes(2);
    expect(users.createSession).toHaveBeenCalled();
  });

  it("logs the account and opens no session if the label can't be set twice", async () => {
    const users = fakeUsers(null);
    users.updateLabels.mockRejectedValue(new AppwriteException("down", 503, "general_unknown"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(signInLineProfile(profile, users)).rejects.toThrow("down");
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]![0]);
    // Never the raw LINE user ID or the name (SUC-50): a 16-hex hash only.
    expect(line).not.toContain(profile.lineUserId);
    expect(line).not.toContain(profile.displayName);
    expect(line).toMatch(/user [0-9a-f]{16}\b/);
    log.mockRestore();
    expect(users.createSession).not.toHaveBeenCalled();
  });

  it("caps very long LINE names to Appwrite's 128 characters", async () => {
    const users = fakeUsers(null);
    await signInLineProfile({ ...profile, displayName: "ก".repeat(300) }, users);
    expect(users.create.mock.calls[0]![0].name).toHaveLength(128);
  });

  it("never takes the deleted-account marker as a name, so a live Member can't read as a former member (SUC-54)", async () => {
    const users = fakeUsers(null);
    await signInLineProfile({ ...profile, displayName: FORMER_MEMBER }, users);
    const name = users.create.mock.calls[0]![0].name;
    expect(name).not.toBe(FORMER_MEMBER);
    expect(name).toBe("former member");
  });

  it("does not swallow errors other than not-found", async () => {
    const users = fakeUsers(null);
    users.get.mockRejectedValueOnce(new AppwriteException("boom", 500, "general_unknown"));
    await expect(signInLineProfile(profile, users)).rejects.toThrow("boom");
    expect(users.create).not.toHaveBeenCalled();
  });
});

describe("findLineActor", () => {
  it("matches a LINE user ID to the account our LINE sign-in made", async () => {
    expect(await findLineActor(fakeUsers(account()), profile.lineUserId)).toEqual({ userId: profile.lineUserId, name: "แพร" });
  });

  it("is null for someone who never signed in, and for an account made another way", async () => {
    expect(await findLineActor(fakeUsers(null), profile.lineUserId)).toBeNull();
    expect(await findLineActor(fakeUsers(account({ email: "x@example.com" })), profile.lineUserId)).toBeNull();
    expect(await findLineActor(fakeUsers(account({ labels: [] })), profile.lineUserId)).toBeNull();
  });

  it("never looks up something that isn't a LINE user ID", async () => {
    const users = fakeUsers(account());
    expect(await findLineActor(users, "../users")).toBeNull();
    expect(users.get).not.toHaveBeenCalled();
  });
});
