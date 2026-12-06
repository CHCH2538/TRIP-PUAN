import Link from "next/link";
import { ShieldX, Unlink } from "lucide-react";
import { ResultState, buttonVariants } from "@/components/tp";
import { getStrings } from "@/strings";

export type ClaudeConsentErrorProps = {
  /**
   * refused: a client we refuse (its client_id matches no known app, or its document can't be read).
   * It names no host and no app: nothing about a refused client is checked.
   * invalid: anything else wrong with the request (a redirect URI the client doesn't list, a missing or
   * changed parameter, a broken or expired link).
   */
  kind: "refused" | "invalid";
};

/**
 * The whole /oauth/authorize screen when the request fails its check: what happened and one way on,
 * to My Trips. It never redirects and never links back to the client (no open redirect): the request
 * isn't trusted, so neither is its redirect URI. The title is the page's h1.
 */
export function ClaudeConsentError({ kind }: ClaudeConsentErrorProps) {
  const text = getStrings().claudeConnection.consent[kind];
  return (
    <ResultState
      as="h1"
      tone="error"
      icon={kind === "refused" ? ShieldX : Unlink}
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
