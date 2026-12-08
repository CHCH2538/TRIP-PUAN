import { notFound, redirect } from "next/navigation";
import { Wallet } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { TopBar } from "@/components/tp/top-bar";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getPayFor } from "@/server/data/payments";
import { formatDayTime } from "@/domain/dates";
import { getAccountChangedNotice, getWaitingReceivingAccountFor } from "@/server/data/pool-wallets";
import { qrSvg } from "@/server/qr-svg";
import { format } from "@/strings";
import { backFromPay } from "../../../_components/pay-items";
import { makePartPayQrAction, revealTripAccountAction } from "../../actions";
import { PayBankSheet } from "./_components/pay-bank-sheet";
import { PaySheet } from "./_components/pay-sheet";
import { getLocale, getRequestStrings } from "@/server/locale";

// S09 Pay: the viewer's own amount still owed for this Collection, as a PromptPay QR to the Money
// holder. Members only ("not found" otherwise). The amount and the QR come from the server's records;
// nothing in the URL sets them. Nothing left to pay (paid or exempt) goes back to the Collection.
// While a new Money holder is asked, there is no QR: nobody knows yet whose account to pay. While a
// Slip waits for the Money holder, the Member is not asked to pay again: S10 shows the Slip instead.
// SUC-86: a Trip with no Trip account (an old link) says so, with no QR, no number and no placeholder.
// A Trip account that is a bank account has no QR: its masked details, with a copy button on the number.
export default async function PayPage({ params, searchParams }: PageProps<"/trips/[tripId]/collections/[collectionId]/pay">) {
  const locale = await getLocale();
  const { tripId, collectionId } = await params;
  const { from } = await searchParams;
  const collectionPath = `/trips/${encodeURIComponent(tripId)}/collections/${encodeURIComponent(collectionId)}`;
  // SUC-102: opened from the pay screen (`?from=pay`, that word only), back goes there, not to the Collection.
  const backHref = backFromPay(from, tripId, collectionPath);
  await requireActor(`${collectionPath}/pay`);
  const ctx = await getDataContext();
  const view = await getPayFor(ctx, tripId, collectionId);
  if (!view) notFound();
  // A Left member (SUC-26) sends no Slip, so gets no QR: the Money holder records what they pay.
  // A Closed or archived Trip (SUC-56) takes no payment: the Collection page says so.
  if (view.state === "nothing" || view.state === "view_only" || view.state === "trip_ended") redirect(collectionPath);
  if (view.state === "slip_waiting") redirect(`${collectionPath}/slip`);
  if (view.state === "no_account") {
    const strings = getRequestStrings();
    const n = strings.noTripAccount;
    return (
      <main className="flex flex-1 flex-col">
        <TopBar title={strings.pay.title} backHref={backHref} />
        <Banner
          variant="info"
          icon={Wallet}
          title={view.isCreator ? n.holdsForNow.creator : format(n.holdsForNow.member, { creator: view.creatorName })}
          body={n.payBody}
          className="mt-2"
        />
      </main>
    );
  }
  if (view.state === "holder_changing") {
    const t = getRequestStrings().pay;
    return (
      <main className="flex flex-1 flex-col">
        <TopBar title={t.title} backHref={backHref} />
        <Banner variant="info" title={t.holderChangingTitle} body={t.holderChangingBody} className="mt-2" />
      </main>
    );
  }

  // A Member only (getPayFor checked): the receiving account changed lately, so an old saved QR is stale.
  // SUC-62 §4c: a new account waiting its 12 hours. The QR stays the old account's; one line says when it changes.
  const [accountChanged, waiting] = await Promise.all([getAccountChangedNotice(ctx.db, tripId), getWaitingReceivingAccountFor(ctx, tripId)]);
  // The sheet's scrim covers this Collection's TopBar, not an empty page (B-25, from a LINE card link).
  const t = getRequestStrings();
  const accountChanging = waiting
    ? format(t.receivingAccount.pending.payLine, { last4: waiting.last4, when: formatDayTime(waiting.effectiveAt, locale) })
    : undefined;
  const title = view.collection.name?.trim() || format(t.pay.collection, { number: view.collection.number });
  if (view.state === "owes_bank") {
    // Masked values only, named one by one: the bank, the last 4 digits, the shortened account name.
    const { bankCode, last4, shortName } = view.holder.account;
    return (
      <main className="flex flex-1 flex-col">
        <TopBar title={title} backHref={backHref} />
        <PayBankSheet
          satang={view.satang}
          collectionNumber={view.collection.number}
          collectionName={view.collection.name ?? undefined}
          dueDate={view.collection.dueDate}
          isEarly={view.isEarly}
          holder={{ displayName: view.holder.displayName, account: { kind: "bank", bankCode, last4, shortName } }}
          revealAction={revealTripAccountAction.bind(null, tripId, collectionId)}
          slipHref={`${collectionPath}/slip?new=1`}
          closeHref={backHref}
          accountChanged={accountChanged ?? undefined}
          accountChanging={accountChanging}
        />
      </main>
    );
  }
  return (
    <main className="flex flex-1 flex-col">
      <TopBar title={title} backHref={backHref} />
      <PaySheet
        qrSvg={qrSvg(view.payload)}
        satang={view.satang}
        collectionNumber={view.collection.number}
        collectionName={view.collection.name ?? undefined}
        dueDate={view.collection.dueDate}
        isEarly={view.isEarly}
        holder={view.holder}
        slipHref={`${collectionPath}/slip?new=1`}
        closeHref={backHref}
        accountChanged={accountChanged ?? undefined}
        accountChanging={accountChanging}
        partPayAction={makePartPayQrAction.bind(null, tripId, collectionId)}
      />
    </main>
  );
}
