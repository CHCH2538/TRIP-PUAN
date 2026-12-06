import { notFound, redirect } from "next/navigation";
import { Banner, TopBar } from "@/components/tp";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getPayFor } from "@/server/data/payments";
import { formatDayTime } from "@/domain/dates";
import { getAccountChangedNotice, getWaitingReceivingAccountFor } from "@/server/data/pool-wallets";
import { qrSvg } from "@/server/qr-svg";
import { format } from "@/strings";
import { PaySheet } from "./_components/pay-sheet";
import { getLocale, getRequestStrings } from "@/server/locale";

// S09 Pay: the viewer's own amount still owed for this Collection, as a PromptPay QR to the Money
// holder. Members only ("not found" otherwise). The amount and the QR come from the server's records;
// nothing in the URL sets them. Nothing left to pay (paid or exempt) goes back to the Collection.
// While a new Money holder is asked, there is no QR: nobody knows yet whose account to pay. While a
// Slip waits for the Money holder, the Member is not asked to pay again: S10 shows the Slip instead.
export default async function PayPage({ params }: PageProps<"/trips/[tripId]/collections/[collectionId]/pay">) {
  const locale = await getLocale();
  const { tripId, collectionId } = await params;
  const collectionPath = `/trips/${encodeURIComponent(tripId)}/collections/${encodeURIComponent(collectionId)}`;
  await requireActor(`${collectionPath}/pay`);
  const ctx = await getDataContext();
  const view = await getPayFor(ctx, tripId, collectionId);
  if (!view) notFound();
  // A Left member (SUC-26) sends no Slip, so gets no QR: the Money holder records what they pay.
  // A Closed or archived Trip (SUC-56) takes no payment: the Collection page says so.
  if (view.state === "nothing" || view.state === "view_only" || view.state === "trip_ended") redirect(collectionPath);
  if (view.state === "slip_waiting") redirect(`${collectionPath}/slip`);
  // SUC-86: a Trip with no Trip account shows no QR and no number, and a bank account has no QR. Their
  // own screens come with the next PR; until then the Collection page.
  if (view.state === "no_account" || view.state === "owes_bank") redirect(collectionPath);
  if (view.state === "holder_changing") {
    const t = getRequestStrings().pay;
    return (
      <main className="flex flex-1 flex-col">
        <TopBar title={t.title} backHref={collectionPath} />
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
  return (
    <main className="flex flex-1 flex-col">
      <TopBar title={title} backHref={collectionPath} />
      <PaySheet
        qrSvg={qrSvg(view.payload)}
        satang={view.satang}
        collectionNumber={view.collection.number}
        collectionName={view.collection.name ?? undefined}
        dueDate={view.collection.dueDate}
        isEarly={view.isEarly}
        holder={view.holder}
        slipHref={`${collectionPath}/slip?new=1`}
        closeHref={collectionPath}
        accountChanged={accountChanged ?? undefined}
        accountChanging={accountChanging}
      />
    </main>
  );
}
