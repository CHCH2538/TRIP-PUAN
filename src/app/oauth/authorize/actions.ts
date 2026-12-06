"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { needsFreshSignIn } from "@/server/auth/fresh-sign-in";
import { getActor } from "@/server/auth/session";
import { runAction } from "@/server/data";
import type { RawParams } from "@/server/oauth/authorization-request";
import { allowClaude, denyRedirect } from "@/server/data/claude-grants";
import { storeAuthorizationRequest } from "@/server/data/oauth-requests";

/**
 * SUC-29 Allow. `params` is bound by the page but comes back from the browser, so allowClaude checks
 * every one again (client, exact redirect URI, PKCE S256, scope, resource) before any code exists.
 * Who it is for comes from the session only. Only the tick boxes are read from the form: `box`, once
 * per write box ticked (a known app, SUC-89: allowClaude takes only a box's own name, and only when
 * its scope was asked for), and `trust` (an unknown app, SUC-90: allowClaude refuses one without it).
 *
 * An unknown app whose Allow came after the 10 minutes ran out: the request is stored and the person
 * goes back to /oauth/authorize by its ID, which shows the fresh sign-in step again.
 */
export async function allowAction(params: unknown, _state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await runAction(allowClaude, { params, boxes: formData.getAll("box"), trust: formData.get("trust") === "on" });
  if (result.ok) redirect(result.data);
  if (needsFreshSignIn(result)) {
    const stored = await runAction(storeAuthorizationRequest, { params });
    if (stored.ok) redirect(`/oauth/authorize?request=${stored.data}`);
  }
  return result;
}

/**
 * SUC-29 Deny: access_denied to the redirect URI only once it is checked to be the client's own.
 * Signed-in people only, like the page: otherwise anyone could make the server fetch client metadata.
 */
export async function denyAction(params: unknown): Promise<ActionResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "forbidden" };
  const url = typeof params === "object" && params !== null ? await denyRedirect(params as RawParams, actor.userId) : null;
  if (!url) return { ok: false, error: "invalid", issues: [{ path: "request", code: "invalid_request" }] };
  redirect(url);
}
