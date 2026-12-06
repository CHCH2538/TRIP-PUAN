import { accountLabels } from "@/server/data/account-ref";

/**
 * Appwrite account labels in memory, by user ID (SUC-54's history reference is one). Every account
 * starts with `line`, as LINE sign-in makes it. Put in place before every test by src/test/setup.ts, by
 * plain assignment so `vi.restoreAllMocks()` keeps it.
 */
export const fakeLabels = new Map<string, string[]>();

export const labelsOf = (userId: string) => fakeLabels.get(userId) ?? ["line"];

export function useFakeAccountLabels(): void {
  fakeLabels.clear();
  accountLabels.get = async (userId) => [...labelsOf(userId)];
  accountLabels.set = async (userId, labels) => void fakeLabels.set(userId, [...labels]);
}
