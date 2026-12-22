import { notFound, redirect } from "next/navigation";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { TopBar } from "@/components/tp/top-bar";
import { settlementProgressCard } from "@/domain/share-cards";
import { bangkokToday } from "@/domain/trip-phase";
import { resolveTripColors } from "@/domain/trip-theme";
import { requireActor } from "@/server/auth/session";
import { appUrl } from "@/server/app-url";
import { getDataContext } from "@/server/data";
import { getPayeeAccountChangedFor } from "@/server/data/account-promptpay";
import { isClosedTripFor } from "@/server/data/pool-expenses";
import { getAccountChangedNotice } from "@/server/data/pool-wallets";
import { getSettlementFor, isTryAgain } from "@/server/data/settlement";
import { getTripFor } from "@/server/data/trips";
import { themeKey } from "../../_components/look-draft";
import { backFromPay } from "../_components/pay-items";
import { ShareToGroupButton } from "../_components/share-to-group-button";
import { markTransferSentAction, receiveTransferAction, undoTransferSentAction } from "./actions";
import { SettlementList } from "./_components/settlement-list";
import { settlementProgressShareText } from "./_components/share-text";
import { TransferSheet } from "./_components/transfer-sheet";
import { roleOf } from "./_components/types";
import { payDetailsOf } from "./pay-details";
import { qrOf, settlementPath, uiTransferOf } from "./view-data";
import { getLocale, getRequestStrings } from "@/server/locale";

// SUC-27 S06c progress: every transfer, for every Member of the Trip (anyone else gets "not found").
// `?transfer=<id>` opens that transfer's sheet (S15). Read per request: the payer's QR carries their
// receiver's PromptPay, so nothing here is cached.
export default async function SettlementPage({ params, searchParams }: PageProps<"/trips/[tripId]/settlement">) {
  await getLocale();
  const { tripId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const listPath = settlementPath(tripId);
  await requireActor(listPath);
  const ctx = await getDataContext();
  const today = bangkokToday();
  const [view, trip] = await Promise.all([getSettlementFor(ctx, tripId, { today }), getTripFor(ctx, tripId)]);
  if (!view || !trip) notFound();

  const t = getRequestStrings().settlement;
  // SUC-102: a transfer opened from the pay screen (`?from=pay`, that word only) goes back there.
  const backHref = backFromPay(query.from, tripId, tripPath);
  const top = <TopBar title={t.list.screenTitle} backHref={backHref} />;
  if (isTryAgain(view)) {
    return (
      <main className="flex flex-1 flex-col pb-8">
        {top}
        <ChangedNotice {...t.tryAgain} autoFocus={false} className="mt-3" />
      </main>
    );
  }
  // Before it starts, the Trip home shows what it does and who starts it.
  if (!view.started) redirect(tripPath);

  const transfers = view.transfers.map((x) => uiTransferOf(tripId, x));
  // SUC-42 C7a: counts only. Where the picker can't open, LINE's share link carries the plain text.
  const shareText = settlementProgressShareText({ tripName: view.tripName, transfers, url: appUrl(listPath) });
  const progressCard = settlementProgressCard({
    tripName: view.tripName,
    colors: resolveTripColors(themeKey(trip.look.theme)),
    doneCount: transfers.filter((x) => x.status === "received").length,
    totalCount: transfers.length,
    url: appUrl(listPath),
  });
  const shareSlot = (
    <ShareToGroupButton messages={[progressCard]} fallbackUrl={`https://line.me/R/share?text=${encodeURIComponent(shareText)}`} label={t.share.button} className="w-full" />
  );

  const openId = typeof query.transfer === "string" ? query.transfer : null;
  const open = openId ? view.transfers.find((x) => x.transferId === openId) : undefined;
  let sheet = null;
  if (open) {
    const transfer = uiTransferOf(tripId, open);
    const role = roleOf(transfer);
    // The payer is told when the account they pay changed lately (SUC-48): the Pool wallet's receiving
    // account, or the receiving Member's own PromptPay (read only through SUC-38's gate).
    const accountChanged =
      role !== "payer"
        ? null
        : transfer.to.kind === "pool"
          ? await getAccountChangedNotice(ctx.db, tripId)
          : await getPayeeAccountChangedFor(ctx, tripId, transfer.to.memberId, today);
    // SUC-28: a Closed (or archived) Trip takes no mark; its open transfers stay as they are, view-only.
    const takesMarks = !(await isClosedTripFor(ctx, tripId));
    // SUC-82: for a Name-only receiver, whoever the server names confirms on their behalf (the payer
    // only when nobody else can, and then their "โอนแล้ว" closes it). The mutation checks again.
    const mayReceive = role === "receiver" || Boolean(open.onBehalf?.mayConfirm);
    const qr = qrOf(open);
    // SUC-87: with no QR to show (a bank account, or nothing on file), the payer gets the receiver's
    // details to copy: masked, read through the gate, and only while the Trip takes payments.
    const details = !qr && takesMarks && role === "payer" ? await payDetailsOf(ctx, tripId, open, today) : undefined;
    sheet = (
      <TransferSheet
        key={`${transfer.transferId}-${transfer.status}`}
        transfer={transfer}
        today={today}
        version={view.version}
        qr={qr}
        details={details}
        accountChanged={accountChanged ?? undefined}
        markSentAction={takesMarks && role === "payer" && !mayReceive && transfer.status === "todo" ? markTransferSentAction.bind(null, tripId) : undefined}
        undoSentAction={takesMarks && role === "payer" && transfer.status === "sent" ? undoTransferSentAction.bind(null, tripId) : undefined}
        receiveAction={takesMarks && mayReceive && transfer.status !== "received" ? receiveTransferAction.bind(null, tripId) : undefined}
        undone={query.undone === "1" && role === "payer" && transfer.status === "todo"}
        shareSlot={transfer.status === "received" ? shareSlot : undefined}
        // Only straight after "ได้รับแล้ว" (receiveTransferAction): once, for the receiver who tapped.
        celebrate={query.celebrate === "1" && role === "receiver" && transfer.status === "received"}
        closeHref={backFromPay(query.from, tripId, listPath)}
      />
    );
  }

  return (
    <main className="flex flex-1 flex-col pb-8">
      {top}
      <SettlementList transfers={transfers} recalculatedOn={view.recalculatedOn ?? undefined} shareSlot={shareSlot} />
      {sheet}
    </main>
  );
}
