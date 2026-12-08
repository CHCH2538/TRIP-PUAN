import Link from "next/link";
import { Unlink, Unplug } from "lucide-react";
import { ResultState } from "@/components/tp/result-state";
import { buttonVariants } from "@/components/tp/button-variants";
import { getStrings } from "@/strings";

export type ClaudeConsentErrorProps = {
  /**
   * refused: a client we refuse, or a redirect URI it may not use. The same screen for every reason
   * (SUC-90, security condition 4): it names no host and no app, because nothing about a refused
   * client is checked, and it has no button at all. It sits under the page's TopBar (the h1), so its
   * title is an h2.
   * invalid: anything else wrong with the request (a missing or changed parameter, a broken or expired link).
   */
  kind: "refused" | "invalid";
};

/**
 * The whole /oauth/authorize screen when the request fails its check. It never redirects and never
 * links back to the client (no open redirect): the request isn't trusted, so neither is its redirect
 * URI. `invalid` has one way on, to My Trips, and its title is the page's h1; `refused` has none.
 */
export function ClaudeConsentError({ kind }: ClaudeConsentErrorProps) {
  const text = getStrings().claudeConnection.consent[kind];
  if (kind === "refused") return <ResultState as="h2" icon={Unplug} title={text.title} body={text.body} className="flex-1" />;
  return (
    <ResultState
      as="h1"
      tone="error"
      icon={Unlink}
      title={text.title}
      body={text.body}
      className="flex-1"
      action={
        <Link href="/" className={buttonVariants({ block: true })}>
          {getStrings().errors.toMyTrips}
        </Link>
      }
    />
  );
}
