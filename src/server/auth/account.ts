import "server-only";
import { createHash } from "node:crypto";
import { AppwriteException } from "node-appwrite";
import { isLocale, LOCALE_PREF, type Locale } from "@/strings/locale";
import { liveName } from "../data/member-name";
import type { Actor } from "../data/mutation";
import type { LineProfile } from "./line";

/** The account fields this module reads. */
export type AppwriteAccount = {
  $id: string;
  name: string;
  prefs: Record<string, unknown>;
  labels: string[];
  email: string;
  phone: string;
  /** Empty when no password was ever set. */
  passwordUpdate: string;
};

/** The slice of Appwrite's Users service this module needs (lets tests pass a fake). */
export type AccountUsersApi = {
  get(params: { userId: string }): Promise<AppwriteAccount>;
  create(params: { userId: string; name?: string }): Promise<AppwriteAccount>;
  updateLabels(params: { userId: string; labels: string[] }): Promise<unknown>;
  updateName(params: { userId: string; name: string }): Promise<unknown>;
  updatePrefs(params: { userId: string; prefs: Record<string, unknown> }): Promise<unknown>;
  createSession(params: { userId: string }): Promise<{ $id: string; secret: string; expire: string }>;
};

/**
 * `id`: the Appwrite session ID (not a secret; a fresh session is recorded under a hash of it).
 * `savedLocale`: the language the person saved in their prefs (SUC-30), or null for none or one we don't know.
 */
export type NewSession = { id: string; secret: string; expiresAt: Date; savedLocale: Locale | null };

/** Only the server can set labels, so this marks accounts our LINE sign-in created. */
export const LINE_ACCOUNT_LABEL = "line";

/** An account with this LINE user ID exists but wasn't made by LINE sign-in. Refuse rather than hand it over. */
export class LineAccountConflictError extends Error {
  constructor() {
    super("Account exists but is not a LINE-only account");
    this.name = "LineAccountConflictError";
  }
}

const MAX_NAME_LENGTH = 128;

function isNotFound(error: unknown) {
  return error instanceof AppwriteException && error.code === 404;
}
function isConflict(error: unknown) {
  return error instanceof AppwriteException && error.code === 409;
}

/**
 * True only for accounts our LINE sign-in created and nobody added another way in to.
 * Stops a pre-hijack: someone signing up first with the victim's LINE user ID as the ID
 * and their own email or password, then waiting for the victim to sign in with LINE.
 */
function isLineOnlyAccount(account: AppwriteAccount): boolean {
  return account.labels.includes(LINE_ACCOUNT_LABEL) && !account.email && !account.phone && !account.passwordUpdate;
}

async function findOrCreateAccount(users: AccountUsersApi, userId: string, name: string): Promise<AppwriteAccount> {
  try {
    return await users.get({ userId });
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
  let created: AppwriteAccount;
  try {
    created = await users.create({ userId, name });
  } catch (error) {
    // Taken between our lookup and create: judge whoever made it by the same rule.
    if (isConflict(error)) return users.get({ userId });
    throw error;
  }
  const labels = [...created.labels, LINE_ACCOUNT_LABEL];
  try {
    await users.updateLabels({ userId, labels });
  } catch {
    try {
      await users.updateLabels({ userId, labels });
    } catch (error) {
      // Without the label this account can't sign in. Logged so someone can add "line" by hand: never the
      // raw LINE user ID (SUC-50), only a 16-hex hash of it, as the Trip delete log does.
      const logId = createHash("sha256").update(userId).digest("hex").slice(0, 16);
      console.error(`LINE label not set on new account (user ${logId}); find the account with no "${LINE_ACCOUNT_LABEL}" label in Appwrite and add it`);
      throw error;
    }
  }
  return { ...created, labels };
}

/** A LINE user ID: "U" and 32 hex characters. A group ID starts with "C" and a room ID with "R". */
export const LINE_USER_ID = /^U[0-9a-f]{32}$/;

/**
 * The bot's account match: the person behind a LINE user ID from a signature-checked webhook event,
 * or null when they never signed in (or the account wasn't made by our LINE sign-in).
 */
export async function findLineActor(users: Pick<AccountUsersApi, "get">, lineUserId: string): Promise<Actor | null> {
  if (!LINE_USER_ID.test(lineUserId)) return null;
  try {
    const account = await users.get({ userId: lineUserId });
    return isLineOnlyAccount(account) ? { userId: account.$id, name: account.name } : null;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/**
 * Finds or creates the account for a verified LINE profile and opens a session.
 * The account ID IS the LINE user ID, so the bot can find a person by it later.
 */
export async function signInLineProfile(profile: LineProfile, users: AccountUsersApi): Promise<NewSession> {
  const userId = profile.lineUserId;
  const name = liveName([...profile.displayName].slice(0, MAX_NAME_LENGTH).join(""));

  const account = await findOrCreateAccount(users, userId, name);
  if (!isLineOnlyAccount(account)) throw new LineAccountConflictError();

  if (account.name !== name) await users.updateName({ userId, name });
  if (account.prefs.linePictureUrl !== profile.pictureUrl) {
    await users.updatePrefs({ userId, prefs: { ...account.prefs, linePictureUrl: profile.pictureUrl } });
  }

  const session = await users.createSession({ userId });
  const saved = account.prefs[LOCALE_PREF];
  return { id: session.$id, secret: session.secret, expiresAt: new Date(session.expire), savedLocale: isLocale(saved) ? saved : null };
}
