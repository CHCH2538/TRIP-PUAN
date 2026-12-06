import "server-only";
import type { ActionResult } from "@/lib/action-result";
import { getDataContext } from "@/server/data";
import { ACCOUNT_REVEALS_PER_MINUTE, checkLimit } from "@/server/limits";

type DataContext = Awaited<ReturnType<typeof getDataContext>>;

/**
 * ADR 0008 §7.3: THE body of every show / copy action, the only way a whole account number (and a bank
 * account's whole name) leaves the server. Each action is a Server Action (a POST that Next.js answers
 * with `no-store`), never a GET route, never a URL, never a tool of an AI app; it binds its own gated
 * read and hands it here.
 *
 * The tap is counted per person before anything is read, on one counter for every such action, and
 * refused when the counter can't be reached. `read` runs its own gate on every call and answers null
 * to anyone it does not let through: one plain refusal, whatever the reason. The answer is not logged,
 * stored or cached here; a failure logs the error's name only, never its message.
 */
export async function revealAccount<Account>(name: string, read: (ctx: DataContext) => Promise<Account | null>): Promise<ActionResult<Account>> {
  try {
    const ctx = await getDataContext();
    if (!ctx.actor) return { ok: false, error: "forbidden" };
    if (!(await checkLimit(ctx.db, "account-reveal", ctx.actor.userId, { perMinute: ACCOUNT_REVEALS_PER_MINUTE, failClosed: true }))) {
      return { ok: false, error: "rate_limited" };
    }
    const account = await read(ctx);
    return account ? { ok: true, data: account } : { ok: false, error: "forbidden" };
  } catch (error) {
    console.error(`${name} failed:`, error instanceof Error ? error.name : "unknown error");
    return { ok: false, error: "failed" };
  }
}
