import "server-only";
import { z } from "zod";
import { findBotActor } from "../auth/session";
import { tablesDb } from "../data/db";
import { lineUserLocale } from "../data/locale-pref";
import { appwriteSlipImages } from "../data/slip-images";
import { readAppOriginEnv, readLineBotEnv, type LineBotEnv } from "../env";
import { inAppSlipCheck } from "../slip-check";
import { createLineClient } from "./client";
import { appLinks } from "./links";
import { afterSlipSent } from "./payment-notices";
import { isValidLineSignature } from "./signature";
import { handleLineEvents } from "./webhook";

/**
 * POST /api/line/webhook (SUC-16). Checks X-Line-Signature on the raw body before anything else: a
 * missing or wrong signature gets 401 and nothing happens. A good request gets 200 at once; its
 * events are handled after the response (`defer`), well inside a reply token's lifetime.
 */

const payload = z.object({ events: z.array(z.unknown()) });

/** "join×1, message×2": event types and counts, the only things the webhook logs. */
function describeEvents(events: unknown[]): string {
  const counts = new Map<string, number>();
  for (const e of events) {
    const type = (e as { type?: unknown } | null)?.type;
    const name = typeof type === "string" && /^[a-zA-Z]{1,32}$/.test(type) ? type : "other";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, n]) => `${name}×${n}`).join(", ") || "none";
}

export async function receiveLineWebhook(
  request: Request,
  /** `origin` is for tests only; the app always uses APP_ORIGIN, never the request's host. */
  options: { defer: (task: () => Promise<void>) => void; origin?: string },
): Promise<Response> {
  let env: LineBotEnv;
  try {
    env = readLineBotEnv();
  } catch (error) {
    console.error("LINE webhook not configured:", error instanceof Error ? error.message : "unknown error");
    return new Response(null, { status: 500 });
  }

  // Read the raw body once, as bytes: the signature is over exactly these bytes.
  const rawBody = Buffer.from(await request.arrayBuffer());
  if (!isValidLineSignature(env.channelSecret, rawBody, request.headers.get("x-line-signature"))) {
    return new Response(null, { status: 401 });
  }

  let events: unknown[];
  try {
    events = payload.parse(JSON.parse(rawBody.toString("utf8"))).events;
  } catch {
    return new Response(null, { status: 400 });
  }
  console.info(`LINE webhook: ${describeEvents(events)}`);

  if (events.length > 0) {
    options.defer(() =>
      handleLineEvents(
        {
          db: tablesDb(),
          line: createLineClient({ channelAccessToken: env.channelAccessToken }),
          findActor: findBotActor,
          localeOf: lineUserLocale,
          links: appLinks({ liffId: env.liffId, origin: options.origin ?? readAppOriginEnv().APP_ORIGIN }),
          slips: { images: appwriteSlipImages(), check: inAppSlipCheck },
          slipSent: (tripId, slipId) => options.defer(() => afterSlipSent(tripId, slipId)),
        },
        events,
      ),
    );
  }
  return new Response(null, { status: 200 });
}
