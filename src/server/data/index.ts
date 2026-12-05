import "server-only";
import { Query } from "node-appwrite";
import { cache } from "react";
import type { ActionResult } from "@/lib/action-result";
import { getActor } from "../auth/session";
import { checkLimit, WRITES_PER_MINUTE } from "../limits";
import { memoizeFor } from "../memoize";
import { tablesDb } from "./db";
import { dedupeReads } from "./dedupe-reads";
import { ForbiddenError, InvalidInputError, type Mutation, type MutationContext } from "./mutation";

export { defineMutation, ForbiddenError, InvalidInputError } from "./mutation";
export type { Actor, Mutation, MutationContext, MutationContext as DataContext } from "./mutation";

/**
 * The context every read and mutation gets: the signed-in person for this request (from the session
 * cookie, never from the request body) and the database. Pages pass it to read functions.
 */
export async function getDataContext(): Promise<MutationContext> {
  return { actor: await getActor(), db: tablesDb() };
}

/**
 * For pages and layouts (SUC-65): getDataContext, made once per request (React `cache`, which never
 * shares between requests), with a database that reads each row or list once (dedupe-reads.ts). The Trip
 * layout, its metadata and the page then share one set of reads; each read function still checks the
 * viewer's permission itself. Never for a mutation: runMutation and runAction use getDataContext.
 */
export const getReadContext = cache(async (): Promise<MutationContext> => ({ actor: await getActor(), db: dedupeReads(tablesDb()) }));

/**
 * Entry point for every data change (Server Actions and route handlers call this).
 * Permission rules live in each mutation's `authorize`, nowhere else.
 */
export async function runMutation<Result>(mutation: Mutation<Result>, rawInput: unknown): Promise<Result> {
  return mutation.execute(await getDataContext(), rawInput);
}

/**
 * For Server Actions: runs the mutation and returns an ActionResult instead of throwing, so a form
 * can show field errors. Unexpected errors are logged by name only and come back as "failed".
 * A signed-in person past WRITES_PER_MINUTE gets "rate_limited" before anything is read or checked
 * (SUC-52). Signed-out calls aren't counted: there is no one to key them by, and authorize refuses them.
 */
export async function runAction<Result>(mutation: Mutation<Result>, rawInput: unknown): Promise<ActionResult<Result>> {
  try {
    const ctx = await getDataContext();
    if (ctx.actor && !(await checkLimit(ctx.db, "write", ctx.actor.userId, { perMinute: WRITES_PER_MINUTE }))) {
      return { ok: false, error: "rate_limited" };
    }
    return { ok: true, data: await mutation.execute(ctx, rawInput) };
  } catch (error) {
    if (error instanceof InvalidInputError) return { ok: false, error: "invalid", issues: [...error.issues] };
    if (error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
    console.error(`${mutation.name} failed:`, error instanceof Error ? error.name : "unknown error");
    return { ok: false, error: "failed" };
  }
}

/**
 * True when the server can reach the Appwrite project AND its API key is accepted.
 * (`client.ping()` does not check the key, so this lists at most one database: needs `databases.read`.)
 * Cached for 60s so the public health check cannot be used to spend Appwrite calls.
 */
export const canReachAppwrite = memoizeFor(60_000, async (): Promise<boolean> => {
  try {
    await tablesDb().list({ queries: [Query.limit(1)], total: false });
    return true;
  } catch (error) {
    console.error("Appwrite check failed:", error instanceof Error ? error.name : "unknown error");
    return false;
  }
});
