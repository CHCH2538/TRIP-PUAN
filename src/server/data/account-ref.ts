import "server-only";
import { randomBytes } from "node:crypto";
import { Users } from "node-appwrite";
import { createAdminClient } from "../appwrite";

/**
 * SUC-54: a random ID per account, made the first time a Change history row needs it: when they are
 * removed from a Trip, so the rows that keep their name can still be found once their account is
 * deleted (change_history.accountRef). Never their user ID or anything made from it, so the rows link to
 * no LINE account. It never leaves the server: the history reads drop it.
 *
 * Kept as one of the account's Appwrite labels, `hr` and the 32 hex characters (34 of the 36 a label may
 * have). Only the server (API key) can set labels; a person can't change or drop theirs. Labels have no
 * other writer once the account exists (sign-in sets `line` only when it creates the account), unlike
 * prefs, which sign-in and the language save rewrite whole: a reference there could be lost to a race.
 * A label is also an Appwrite role (`label:hr…`), but no table, bucket or function grants anything to
 * one: every table has no permissions (schema.ts).
 */

/** The label's start; the row keeps only the hex after it. */
const PREFIX = "hr";

/** 16 random bytes as hex: the only shape taken from a label. */
const LABEL = /^hr([0-9a-f]{32})$/;

const isNotFound = (error: unknown) => (error as { code?: number }).code === 404;

/** Kept on an object so tests can stand in for Appwrite's Users service (API key). */
export const accountLabels: {
  get(userId: string): Promise<string[]>;
  set(userId: string, labels: string[]): Promise<void>;
} = {
  get: async (userId) => (await new Users(createAdminClient()).get({ userId })).labels,
  set: async (userId, labels) => {
    await new Users(createAdminClient()).updateLabels({ userId, labels });
  },
};

/** The references in these labels, in label order. */
const refsIn = (labels: readonly string[]) => labels.flatMap((label) => LABEL.exec(label)?.[1] ?? []);

/**
 * Every reference the account has: one, unless two first removals at the very same moment each added
 * their own. Empty when none, or no such account.
 */
export async function savedAccountRefsOf(userId: string): Promise<string[]> {
  try {
    return refsIn(await accountLabels.get(userId));
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
}

/**
 * The account's reference, added (keeping every other label) when it has none. Null when the account
 * no longer exists: there is then no delete to come. Read again after writing, so the one used is the
 * one stored.
 */
export async function accountRefOf(userId: string): Promise<string | null> {
  let labels: string[];
  try {
    labels = await accountLabels.get(userId);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
  const saved = refsIn(labels)[0];
  if (saved) return saved;
  await accountLabels.set(userId, [...labels, `${PREFIX}${randomBytes(16).toString("hex")}`]);
  const stored = refsIn(await accountLabels.get(userId))[0];
  // Never go on without one: the removal is refused, rather than leave a name nothing can find.
  if (!stored) throw new Error("Account reference was not saved");
  return stored;
}
