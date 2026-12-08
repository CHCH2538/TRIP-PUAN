import { notFound } from "next/navigation";
import { FreshSignIn } from "@/components/tp/fresh-sign-in";
import { TopBar } from "@/components/tp/top-bar";
import { freshSignInHref, isFreshSignIn } from "@/server/auth/fresh-sign-in";
import { freshSignInRetryFor } from "@/server/auth/fresh-sign-in-retry";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getMyPersonalAccountFor } from "@/server/data/account-promptpay";
import { getTripAccountFor, getWaitingReceivingAccountFor, receivingAccountChangeWaitsFor } from "@/server/data/pool-wallets";
import { getTripFor } from "@/server/data/trips";
import { format, getStrings } from "@/strings";
import { accountRowText } from "../../_components/receiving-method-text";
import { ReceivingAccountStatus } from "../../_components/receiving-account-status";
import { ChangePromptPay } from "./_components/change-promptpay";
import { changeReceivingAccountAction } from "./actions";
import { backHrefOf, changeHrefOf } from "./back-href";

// SUC-48, SUC-86: the current Money holder sets or changes the Trip account: a copy of their own Personal
// account or a separate one, typed or from their own bank QR. A Trip created with none yet has nothing to
// change: this screen sets its first Trip account, with no wait.
// Anyone else, or a Closed Trip, gets "not found", the same as a Trip they can't see. A change needs a
// LINE sign-in in the last 10 minutes (changeReceivingAccount refuses otherwise): with an older one, the
// screen sends them through LINE first and back here.
export default async function ChangePromptPayPage({ params, searchParams }: PageProps<"/trips/[tripId]/promptpay">) {
  const { tripId } = await params;
  const { from } = await searchParams;
  const actor = await requireActor(changeHrefOf(tripId, from));
  const ctx = await getDataContext();
  // SUC-62: whether a new account would wait 12 hours, and a change already waiting.
  const [account, waits, waiting, trip, personal] = await Promise.all([
    getTripAccountFor(ctx, tripId),
    receivingAccountChangeWaitsFor(ctx, tripId),
    getWaitingReceivingAccountFor(ctx, tripId),
    getTripFor(ctx, tripId),
    // Offered as "use my Personal account", masked; the server copies the number itself.
    getMyPersonalAccountFor(ctx),
  ]);
  if (!account || !trip) notFound();
  const strings = getStrings();
  const t = strings.receivingAccount.change;

  const back = backHrefOf(tripId, from);
  const source = from === "settings" ? "settings" : undefined;
  return (
    <main className="flex flex-1 flex-col">
      <TopBar title={account.method ? t.title : t.setTitle} backHref={back} />
      <p className="m-0 mt-1 text-small text-ink-muted">{format(t.screenLine, { tripName: trip.name })}</p>
      {/* SUC-62 §4a: the change already waiting, which the Money holder can cancel here too. */}
      <ReceivingAccountStatus tripId={tripId} waiting={waiting} className="mt-2 mb-4" />
      {isFreshSignIn(actor) ? (
        <ChangePromptPay
          tripId={tripId}
          current={account.method}
          personalAccount={personal?.method ? accountRowText(personal.method, strings) : undefined}
          action={changeReceivingAccountAction.bind(null, tripId, source)}
          cancelHref={back}
          waits={waits}
          {...(waiting ? { pendingNote: t.pendingLine } : {})}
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
