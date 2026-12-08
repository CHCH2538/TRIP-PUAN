import { TopBar } from "@/components/tp/top-bar";
import { getStrings } from "@/strings";
import { ClaudeConsentError } from "./_components/claude-consent-error";

/**
 * The refused page (SUC-90, security condition 4): what /oauth/authorize answers, with a 404, for a
 * client we refuse or a redirect URI it may not use. The page calls notFound() for every such reason,
 * so the screen and the status are the same whatever failed. Nothing from the request is shown.
 */
export default function AuthorizeRefused() {
  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={getStrings().claudeConnection.consent.pageTitle} />
      <ClaudeConsentError kind="refused" />
    </main>
  );
}
