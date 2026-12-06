import "server-only";
import { z } from "zod";
import { ForbiddenError, InvalidInputError, type MutationContext } from "../data/mutation";
import { asAiCall } from "../data/record-origin";
import { checkLimit, type Limit } from "../limits";
import { ALL_UNKNOWN_APPS_READS_PER_MINUTE, KNOWN_APP_READS_PER_MINUTE, UNKNOWN_APP_READS_PER_MINUTE } from "../oauth/client-limits";
import { READ_SCOPE, type Scope } from "../oauth/scopes";
import { UNVERIFIED_APP_TOOLS } from "./unverified-app";

/**
 * The one registry of Claude's tools (SUC-29): each name maps to its scope, its hints, its strict
 * arguments and its handler. A handler only builds the call to the same gated read (`get…For` /
 * `list…For`) or mutation the screens use, so the permission rule stays where it is. The scope gate
 * here is the one check this layer adds, on top of the read's or mutation's own, never instead.
 */

/** Read calls per grant per minute: the 600 an hour security agreed for reads (SUC-52's limiter). */
export const READS_PER_MINUTE = 10;
/** Write calls per grant per minute: room for Claude's usual run of 2–3 writes (add a Member, then an expense). */
export const WRITES_PER_MINUTE = 10;
/** Write calls per grant per Bangkok day: the cap on a token that keeps writing all day. */
export const WRITES_PER_DAY = 300;

type Hints =
  | { readOnlyHint: true }
  | { readOnlyHint: false; destructiveHint: boolean; idempotentHint: boolean };

export type Tool<Args extends z.ZodObject = z.ZodObject> = {
  title: string;
  description: string;
  scope: Scope;
  hints: Hints;
  /** `.strict()`: an unknown argument is refused, never ignored. */
  args: Args;
  /** The data for the app, or null when there is nothing this person may see (the read said no). */
  handler: (ctx: MutationContext, args: z.output<Args>) => Promise<Record<string, unknown> | null>;
  /** What an unverified app gets of the handler's data, when that is less (ADR 0007 section 3: `get_settlement`). */
  forUnverifiedApp?: (data: Record<string, unknown>) => Record<string, unknown>;
};

/** Keeps each tool's handler typed by its own arguments. */
export const defineTool = <Args extends z.ZodObject>(tool: Tool<Args>): Tool => tool as unknown as Tool;

/** Issue paths and codes only, never a value someone sent. */
export type Issue = { path: string; code: string };

export type ToolOutcome =
  | { kind: "ok"; data: Record<string, unknown> }
  | { kind: "tool_error"; code: "not_found" | "forbidden" | "invalid_input" | "rate_limited"; issues?: Issue[] }
  | { kind: "unknown_tool" }
  | { kind: "insufficient_scope" };

/**
 * The connected app behind a call, from the stored grant (resolveBearerGrant): unverified or not, and
 * what its per-app read limit counts by. Required: a call that names no app does not compile, so
 * nothing can skip the unverified-app gate by leaving it out.
 */
export type CallerApp = { unverified: boolean; limitKey: string };

export type Caller = { ctx: MutationContext; grantId: string; scopes: readonly Scope[]; app: CallerApp };

/**
 * THE gate for what an unverified app may call: a name on UNVERIFIED_APP_TOOLS that is a read
 * tool. Both, so a write tool could never get through by a mistake in the list. A known app: every tool.
 */
export function toolOpenTo(app: CallerApp, name: string, tool: Tool): boolean {
  return !app.unverified || (UNVERIFIED_APP_TOOLS.has(name) && tool.scope === READ_SCOPE);
}

const issuesOf = (error: z.ZodError): Issue[] => error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code }));

/**
 * Runs one tool for one grant: the name from the fixed map only, then the unverified-app gate, the
 * scope gate, the per-grant limit, the per-app limits, the strict arguments, and the handler.
 * InvalidInputError and ForbiddenError from the read or mutation become tool errors carrying issue
 * codes only. Anything else is the caller's server error.
 */
export async function callTool(tools: ReadonlyMap<string, Tool>, name: string, rawArgs: unknown, caller: Caller): Promise<ToolOutcome> {
  const tool = tools.get(name);
  // A tool an unverified app doesn't have is no tool at all for it: the same answer as a made-up name.
  if (!tool || !toolOpenTo(caller.app, name, tool)) return { kind: "unknown_tool" };
  if (!caller.scopes.includes(tool.scope)) return { kind: "insufficient_scope" };

  // By scope, not hints: anything but a read tool gets the write limits.
  const limits: Array<[string, Limit]> =
    tool.scope === READ_SCOPE
      ? [["mcp-read", { perMinute: READS_PER_MINUTE }]]
    : [
        ["mcp-write", { perMinute: WRITES_PER_MINUTE }],
        ["mcp-write-day", { perDay: WRITES_PER_DAY }],
      ];
  // Fail closed: a token used from outside the app stays limited even while the counter is down.
  for (const [scope, limit] of limits) {
    if (!(await checkLimit(caller.ctx.db, scope, caller.grantId, { ...limit, failClosed: true }))) return { kind: "tool_error", code: "rate_limited" };
  }
  // Per app, across everyone who connected it (ADR 0007 section 5), for reads. After the grant's own
  // limit, so one connection over its limit can't use up the app's. Then every unverified app
  // together, after the app's own, so one app over its limit can't use up everyone's.
  if (tool.scope === READ_SCOPE) {
    const perApp: Array<[string, string, number]> = caller.app.unverified
      ? [
          ["mcp-unknown-app-read", caller.app.limitKey, UNKNOWN_APP_READS_PER_MINUTE],
          ["mcp-unknown-apps-read", "all", ALL_UNKNOWN_APPS_READS_PER_MINUTE],
        ]
      : [["mcp-known-app-read", caller.app.limitKey, KNOWN_APP_READS_PER_MINUTE]];
    for (const [scope, key, perMinute] of perApp) {
      if (!(await checkLimit(caller.ctx.db, scope, key, { perMinute, failClosed: true }))) return { kind: "tool_error", code: "rate_limited" };
    }
  }

  const args = tool.args.safeParse(rawArgs ?? {});
  if (!args.success) return { kind: "tool_error", code: "invalid_input", issues: issuesOf(args.error) };
  try {
    const run = () => tool.handler(caller.ctx, args.data);
    // SUC-89: a write runs as an AI call (record-origin.ts), and only on the context /api/mcp builds
    // (throughAiApp): anything else throws here, a bug. So the rule for what an AI app may edit always
    // knows which connection is acting, also when a handler hands a mutation another database handle.
    const data = await (tool.scope === READ_SCOPE ? run() : asAiCall(caller.ctx, run));
    if (!data) return { kind: "tool_error", code: "not_found" };
    return { kind: "ok", data: caller.app.unverified && tool.forUnverifiedApp ? tool.forUnverifiedApp(data) : data };
  } catch (error) {
    if (error instanceof InvalidInputError) return { kind: "tool_error", code: "invalid_input", issues: [...error.issues] };
    if (error instanceof ForbiddenError) return { kind: "tool_error", code: "forbidden" };
    throw error;
  }
}

/** The tools/list entry: the JSON Schema comes from the same zod schema the call is checked with. */
export function describeTool(name: string, tool: Tool) {
  return {
    name,
    title: tool.title,
    description: tool.description,
    // JSON Schema 2020-12, MCP's default dialect; it names itself in $schema.
    inputSchema: z.toJSONSchema(tool.args),
    annotations: { title: tool.title, ...tool.hints, openWorldHint: false },
  };
}
