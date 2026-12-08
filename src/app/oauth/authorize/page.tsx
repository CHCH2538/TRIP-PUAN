import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { freshSignInHref, isFreshSignIn } from "@/server/auth/fresh-sign-in";
import { freshSignInRetryFor } from "@/server/auth/fresh-sign-in-retry";
import { requireActor } from "@/server/auth/session";
import { getDataContext, runAction } from "@/server/data";
import { unknownConnectionsFull } from "@/server/data/claude-grants";
import { getStoredAuthorizationRequest, storeAuthorizationRequest, storedRequestIdOf } from "@/server/data/oauth-requests";
import { AUTHORIZATION_PARAMS, checkAuthorizationRequest, type RawParams } from "@/server/oauth/authorization-request";
import { clientIdPath, isLoopbackRedirect } from "@/server/oauth/client-metadata";
import { boxesOf } from "@/server/oauth/scopes";
import { getLocale, getRequestStrings } from "@/server/locale";
import { getStrings } from "@/strings";
import { allowAction, denyAction } from "./actions";
import { ClaudeConsent } from "./_components/claude-consent";
import { ClaudeConsentError } from "./_components/claude-consent-error";
import { UnverifiedConsent, UnverifiedFreshSignIn, UnverifiedLimit } from "./_components/unverified-consent";

export const metadata: Metadata = { title: getStrings().claudeConnection.consent.pageTitle, robots: { index: false, follow: false } };

/** The query as it came, arrays included, for coming back here after sign-in. */
function searchOf(query: RawParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) for (const v of [value ?? []].flat()) search.append(key, v);
  return search.toString();
}

const storedRequestHref = (requestId: string) => `/oauth/authorize?request=${requestId}`;

function Invalid() {
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ClaudeConsentError kind="invalid" />
    </main>
  );
}

/**
 * SUC-29, SUC-90 consent for an AI app connection. Behind sign-in (the proxy sends a signed-out person
 * through LINE Login and back here). The request is checked on the server first. A client we refuse,
 * or a redirect URI it may not use, gets the refused page: the same for every reason, a 404, with no
 * way back to the client; the reason goes to the server log only (the host and the rule). Asked every
 * time, even when a connection already exists. Framing is refused for every page (next.config.ts:
 * frame-ancestors 'none', X-Frame-Options DENY), so it can't be clickjacked.
 *
 * A known app (KNOWN_CLIENTS) gets the consent page as before. An unknown app gets the unverified
 * pages, in this order: the limit page when the person already has 3 unverified apps (no Allow); the
 * fresh sign-in step when their LINE sign-in is older than 10 minutes; then the unverified consent.
 * `?request=<id>` is the way back from that sign-in: the request is then read from the row the server
 * stored for this person, and everything else in the URL is ignored.
 */
export default async function AuthorizePage({ searchParams }: PageProps<"/oauth/authorize">) {
  const raw = await searchParams;
  const requestId = storedRequestIdOf(raw.request);
  const actor = await requireActor(requestId ? storedRequestHref(requestId) : `/oauth/authorize?${searchOf(raw)}`);
  // The person's language, for this page and the components under it (useStrings).
  await getLocale();
  const t = getRequestStrings().claudeConnection.consent;
  const ctx = await getDataContext();

  const query = requestId ? await getStoredAuthorizationRequest(ctx, requestId) : raw;
  if (!query) return <Invalid />;
  const checked = await checkAuthorizationRequest(query, actor.userId);

  if (!checked.ok) {
    if (checked.error === "invalid_request") return <Invalid />;
    // The host is what the request sent, unchecked; it is logged, never shown.
    console.warn("oauth authorize refused", { host: checked.refused?.host ?? null, rule: checked.refused?.rule ?? checked.error });
    notFound();
  }

  const { client, redirectUri, scopes } = checked.request;
  // Only the request's own names, as single values, go back to the actions (which check them again).
  const params = Object.fromEntries(AUTHORIZATION_PARAMS.flatMap((name) => (typeof query[name] === "string" ? [[name, query[name]]] : [])));
  const returnsToHost = new URL(redirectUri).host;
  const deny = denyAction.bind(null, params);

  if (client.tier === "known") {
    return (
      <main className="flex flex-1 flex-col pb-8">
        <TopBar title={t.pageTitle} />
        <ClaudeConsent
          client={{ name: client.appName, host: client.host }}
          signedInAs={actor.name}
          loopback={isLoopbackRedirect(redirectUri)}
          returnsToHost={returnsToHost}
          asks={boxesOf(scopes)}
          allowAction={allowAction.bind(null, params)}
          denyAction={deny}
        />
      </main>
    );
  }

  const asker = { host: client.host, returnsToHost };
  const summary = { ...asker, path: clientIdPath(client.clientId), claimedName: client.claimedName, signedInAs: actor.name, askedWrite: boxesOf(scopes).length > 0 };

  if (await unknownConnectionsFull(ctx)) {
    return (
      <main className="flex flex-1 flex-col pb-8">
        <TopBar title={t.pageTitle} />
        <UnverifiedLimit {...summary} denyAction={deny} />
      </main>
    );
  }

  if (!isFreshSignIn(actor)) {
    // The person comes back from LINE to the request stored here, by its ID only. Storing the same
    // request again (a reload, or a sign-in that came back unproven) renews the same row.
    const stored = await runAction(storeAuthorizationRequest, { params });
    if (!stored.ok) return <Invalid />;
    const back = storedRequestHref(stored.data);
    return (
      <main className="flex flex-1 flex-col pb-8">
        <TopBar title={t.pageTitle} />
        <UnverifiedFreshSignIn {...asker} startUrl={freshSignInHref(back)} notProven={await freshSignInRetryFor(back)} denyAction={deny} />
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={t.pageTitle} />
      <UnverifiedConsent {...summary} allowAction={allowAction.bind(null, params)} denyAction={deny} />
    </main>
  );
}
