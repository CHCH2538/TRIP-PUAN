import { notFound } from "next/navigation";
import { FreshSignIn, TopBar } from "@/components/tp";
import { freshSignInHref, isFreshSignIn } from "@/server/auth/fresh-sign-in";
import { freshSignInRetryFor } from "@/server/auth/fresh-sign-in-retry";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getReceivingAccountFor, getWaitingReceivingAccountFor, receivingAccountChangeWaitsFor } from "@/server/data/pool-wallets";
import { getStrings } from "@/strings";
import { ReceivingAccountStatus } from "../../_components/receiving-account-status";
import { ChangePromptPay } from "./_components/change-promptpay";
import { changeReceivingAccountAction } from "./actions";
import { backHrefOf, changeHrefOf } from "./back-href";

// SUC-48: the current Money holder changes the receiving account, typed or from their own bank QR.
// Anyone else, or a Closed Trip, gets "not found", the same as a Trip they can't see. A change needs a
// LINE sign-in in the last 10 minutes (changeReceivingAccount refuses otherwise): with an older one, the
// screen sends them through LINE first and back here.
export default async function ChangePromptPayPage({ params, searchParams }: PageProps<"/trips/[tripId]/promptpay">) {
  const { tripId } = await params;
  const { from } = await searchParams;
  const actor = await requireActor(changeHrefOf(tripId, from));
  const ctx = await getDataContext();
  // SUC-62: whether a new account would wait 12 hours, and a change already waiting.
  const [account, waits, waiting] = await Promise.all([
    getReceivingAccountFor(ctx, tripId),
    receivingAccountChangeWaitsFor(ctx, tripId),
    getWaitingReceivingAccountFor(ctx, tripId),
  ]);
  if (!account) notFound();

  const back = backHrefOf(tripId, from);
  const source = from === "settings" ? "settings" : undefined;
  return (
    <main className="flex flex-1 flex-col">
      <TopBar title={getStrings().receivingAccount.change.title} backHref={back} />
      {/* SUC-62 §4a: the change already waiting, which the Money holder can cancel here too. */}
      <ReceivingAccountStatus tripId={tripId} waiting={waiting} className="mt-2 mb-4" />
      {isFreshSignIn(actor) ? (
        <ChangePromptPay
          tripId={tripId}
          current={account.masked}
          currentLast4={account.last4}
          action={changeReceivingAccountAction.bind(null, tripId, source)}
          cancelHref={back}
          waits={waits}
          {...(waiting ? { pendingNote: getStrings().receivingAccount.change.pendingLine } : {})}
        />
      ) : (
        <FreshSignIn
          reason="promptpay"
          startUrl={freshSignInHref(changeHrefOf(tripId, from))}
          cancelHref={back}
          notProven={await freshSignInRetryFor(changeHrefOf(tripId, from))}
        />
      )}
    </main>
  );
}
