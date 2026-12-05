import type { Metadata } from "next";
import { TopBar } from "@/components/tp";
import { requireActor } from "@/server/auth/session";
import { AUTHORIZATION_PARAMS, checkAuthorizationRequest, type RawParams } from "@/server/oauth/authorization-request";
import { isLoopbackRedirect } from "@/server/oauth/client-metadata";
import { getStrings } from "@/strings";
import { allowAction, denyAction } from "./actions";
import { ClaudeConsent } from "./_components/claude-consent";
import { ClaudeConsentError } from "./_components/claude-consent-error";

export const metadata: Metadata = { title: getStrings().claudeConnection.consent.pageTitle, robots: { index: false, follow: false } };

/** The query as it came, arrays included, for coming back here after sign-in. */
function searchOf(query: RawParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) for (const v of [value ?? []].flat()) search.append(key, v);
  return search.toString();
}

/**
 * SUC-29 consent for an AI app connection. Behind sign-in (the proxy sends a signed-out person through
 * LINE Login and back here). The request is checked on the server first: a client that isn't a known
 * app's or a redirect URI its document doesn't list gets this page, never a redirect. Asked every time, even
 * when a connection already exists. Framing is refused for every page (next.config.ts:
 * frame-ancestors 'none', X-Frame-Options DENY), so it can't be clickjacked.
 */
export default async function AuthorizePage({ searchParams }: PageProps<"/oauth/authorize">) {
  const query = await searchParams;
  const actor = await requireActor(`/oauth/authorize?${searchOf(query)}`);
  const t = getStrings().claudeConnection.consent;
  const checked = await checkAuthorizationRequest(query);

  if (!checked.ok) {
    return (
      <main className="flex flex-1 flex-col pb-8">
        <ClaudeConsentError kind={checked.error === "client" ? "refused" : "invalid"} />
      </main>
    );
  }

  const { client, redirectUri, scopes } = checked.request;
  // Only the request's own names, as single values, go back to the actions (which check them again).
  const params = Object.fromEntries(AUTHORIZATION_PARAMS.flatMap((name) => (typeof query[name] === "string" ? [[name, query[name]]] : [])));
  const loopback = isLoopbackRedirect(redirectUri);

  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={t.pageTitle} />
      <ClaudeConsent
        client={{ name: client.appName, host: client.host }}
        signedInAs={actor.name}
        loopback={loopback}
        returnsToHost={new URL(redirectUri).host}
        asksWrite={scopes.includes("trips:write")}
        allowAction={allowAction.bind(null, params)}
        denyAction={denyAction.bind(null, params)}
      />
    </main>
  );
}
