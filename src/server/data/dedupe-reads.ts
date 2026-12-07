import "server-only";
import type { TablesDB } from "node-appwrite";

/** The TablesDB calls that only read. */
const READS = new Set<PropertyKey>(["getRow", "listRows"]);

/** Each deduped database's reads so far, for forgetReads. */
const readsOf = new WeakMap<object, Map<string, Promise<unknown>>>();

/**
 * SUC-65: the database for one page request, where the same read (same table, row id and queries) goes
 * to Appwrite once, and every caller gets its own copy of the answer. Any other call (a write, a
 * transaction) first forgets every read, so nothing read before a write is handed out after it. A row that
 * isn't there (getRow's 404) is an answer and is kept like a row; any other failed read isn't kept.
 *
 * It keeps rows, never decisions: every read function still runs its own permission check on them. Make
 * one per request only (getReadContext), so nothing is shared between people or requests. Not for
 * mutations: their `run` re-reads state on purpose.
 */
export function dedupeReads(db: TablesDB): TablesDB {
  const reads = new Map<string, Promise<unknown>>();
  const deduped = new Proxy(db, {
    get(target, prop, receiver) {
      const value: unknown = Reflect.get(target, prop, receiver);
      if (typeof value !== "function") return value;
      if (!READS.has(prop)) {
        return (...args: unknown[]) => {
          reads.clear();
          return value.apply(target, args);
        };
      }
      return (...args: unknown[]) => {
        const key = JSON.stringify([prop, args]);
        let read = reads.get(key);
        if (!read) {
          const sent = value.apply(target, args) as Promise<unknown>;
          read = sent;
          reads.set(key, sent);
          sent.catch((error: unknown) => {
            if (prop === "getRow" && (error as { code?: unknown } | null)?.code === 404) return;
            if (reads.get(key) === sent) reads.delete(key);
          });
        }
        return read.then((answer) => structuredClone(answer));
      };
    },
  });
  readsOf.set(deduped, reads);
  return deduped;
}

/** For code that reads again on purpose (readSettlement's second pass): the next reads go to Appwrite. */
export function forgetReads(db: TablesDB): void {
  readsOf.get(db)?.clear();
}
