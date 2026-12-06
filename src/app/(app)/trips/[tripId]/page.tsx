import { notFound } from "next/navigation";
import { ChangedNotice } from "@/components/tp";
import { bangkokToday } from "@/domain/trip-phase";
import { resolveTripColors } from "@/domain/trip-theme";
import { appUrl } from "@/server/app-url";
import { requireActor } from "@/server/auth/session";
import { getReadContext } from "@/server/data";
import { getMyPersonalAccountFor } from "@/server/data/account-promptpay";
import { canRecordAdvanceFor, listMyAdvancesFor, listPendingAdvancesFor } from "@/server/data/advances";
import { getItineraryFor } from "@/server/data/itinerary";
import { isClosedTripFor } from "@/server/data/pool-expenses";
import { getSettlementFor, isTryAgain } from "@/server/data/settlement";
import { getMoneyHolderRequestFor, getReceivingAccountStatusFor } from "@/server/data/pool-wallets";
import { listSideExpensesFor } from "@/server/data/side-expenses";
import { getSidePaymentChoicesFor } from "@/server/data/side-payment-views";
import { listSlipsToReviewFor } from "@/server/data/slip-review";
import { myRejectionsFor } from "@/server/data/slips";
import { getTripHomeFor } from "@/server/data/trip-home";
import { format } from "@/strings";
import { themeKey } from "../_components/look-draft";
import { MyPromptPayRow } from "../_components/my-promptpay";
import { receivingMethodText } from "../_components/receiving-method-text";
import { MyAdvancesSection } from "./advances/_components/my-advances";
import { advanceHref, advancePaybackEntry, myAdvanceRowData, myAdvancesPath } from "./advances/row-data";
import { ApprovalsBlock } from "./approvals/_components/approvals-block";
import { SavedToast } from "./collections/[collectionId]/_components/saved-toast";
import { markTransferSentAction, startSettlementAction } from "./settlement/actions";
import { closeTripAction } from "./settlement/close-actions";
import { SettlementSection } from "./settlement/_components/settlement-section";
import { partyLabel } from "./settlement/_components/settlement-parts";
import { payDetailsFor } from "./settlement/pay-details";
import { settlementPath, settlementShareFor, uiTransferOf } from "./settlement/view-data";
import { ShareToGroupButton } from "./_components/share-to-group-button";
import { PoolLogList } from "./pool-log/_components/pool-log-list";
import { itineraryDayAnchor, nextItinerary } from "./itinerary/_components/itinerary-order";
import { SideExpensesSection } from "./side-expenses/_components/side-expense-list";
import { SidePaymentsAwaiting, SidePaymentsOweRow } from "./side-payments/_components/home-sections";
import { paymentPath, sidePaymentsPath } from "./side-payments/paths";
import { sideExpenseRowData, sideExpensesPath } from "./side-expenses/row-data";
import { SpendingSection } from "./_components/spending/spending-section";
import { CloseTripSection, CloseTripSheet } from "./_components/close-trip";
import { PersonalAccountWaitingBanner } from "./_components/personal-account-waiting-banner";
import { TripHome } from "./_components/trip-home";
import { ReceivingAccountStatus } from "../_components/receiving-account-status";
import { getLocale, getRequestStrings } from "@/server/locale";

/** `?deleted=<number>` from deleteCollectionAction: a Collection number (1–1000), nothing else. */
const DELETED = /^[1-9]\d{0,3}$/;
/** The "ปิดทริป" link's id: focus comes back to it when the close sheet shuts. */
const CLOSE_OPENER_ID = "close-trip";
/** How many of the latest Side expenses the Trip home shows. */
const HOME_SIDE_EXPENSES = 3;

/**
 * SUC-63: seconds the browser keeps this page for a Link back to it (every screen's back button), so
 * going back doesn't wait for the server again. Kept per browser, never shared between people. This
 * person's own changes clear it at once (every Trip Server Action revalidates); someone else's show on the
 * next visit after it runs out. Next.js's per-page form of staleTimes.dynamic, for this page only.
 */
export const unstable_dynamicStaleTime = 30;

// S06 Trip home: every Member of the Trip sees it; anyone else gets "not found".
export default async function TripPage({ params, searchParams }: PageProps<"/trips/[tripId]">) {
  await getLocale();
  const { tripId } = await params;
  const { deleted, deletedAdvance, close, closed } = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  await requireActor(tripPath);
  const ctx = await getReadContext();
  const today = bangkokToday();
  // The queue is the Money holder's only (null for anyone else); rejections are the viewer's own only.
  const [home, holderRequest, queue, rejections, side, pendingAdvances, myAdvances, canRecordAdvance, plan, accountStatus, myAccount, sidePayments] = await Promise.all([
    getTripHomeFor(ctx, tripId, today),
    getMoneyHolderRequestFor(ctx, tripId),
    listSlipsToReviewFor(ctx, tripId),
    myRejectionsFor(ctx, tripId),
    listSideExpensesFor(ctx, tripId),
    // SUC-22: the waiting Advances S14 shows the viewer (canDecide: theirs to decide); null when none ever are.
    listPendingAdvancesFor(ctx, tripId),
    // SUC-22: the viewer's own Advances only, any status, and whether they may record one now.
    listMyAdvancesFor(ctx, tripId),
    canRecordAdvanceFor(ctx, tripId),
    getItineraryFor(ctx, tripId, today),
    // SUC-62 §4: a new receiving account waiting, or one changed in the last 24 hours.
    getReceivingAccountStatusFor(ctx, tripId),
    // SUC-95: the viewer's own Personal account, for a change that waits (and the Settlement's cards, SUC-87).
    getMyPersonalAccountFor(ctx),
    // SUC-85: what the viewer owes in Side expenses, and sent Side payments waiting on them.
    getSidePaymentChoicesFor(ctx, tripId),
  ]);
  if (!home) notFound();
  // SUC-27: the Settlement, in the Settling phase (TripHome places it there); SUC-28: a Closed Trip's, read-only.
  const phase = home.phaseInfo.phase;
  const settlement = phase === "settling" || phase === "closed" ? await getSettlementFor(ctx, tripId, { today }) : null;

  const strings = getRequestStrings();
  const collectionPath = (collectionId: string) => `${tripPath}/collections/${encodeURIComponent(collectionId)}`;
  const deletedNumber = typeof deleted === "string" && DELETED.test(deleted) ? Number(deleted) : null;
  const recent = home.recentPoolLog.map((entry) =>
    entry.kind === "advanceRepayment"
      ? advancePaybackEntry(entry, advanceHref(tripId, entry.expenseId, "home"))
      : entry.kind === "takeBack"
        ? // SUC-84: one row per take-back; it opens nothing.
          entry
        : {
          ...entry,
          href:
            entry.kind === "poolExpense"
              ? `${tripPath}/expenses/${encodeURIComponent(entry.expenseId)}?from=home`
              : collectionPath(entry.collection.collectionId),
        },
  );
  const waiting = queue?.slips ?? [];
  // As S14: the viewer's own Advance waits for someone else, so it isn't theirs to count.
  const advancesWaiting = (pendingAdvances ?? [])
    .filter((a) => a.canDecide)
    .map((a) => ({ advanceId: a.expenseId, title: a.title, satang: a.satang, payerName: a.paidBy.displayName, recordedAt: a.recordedAt }));
  const waitingCount = waiting.length + advancesWaiting.length;
  // SUC-25: shown in the Trip phase only (TripHome places it there).
  const spending = {
    ...home.spending,
    categories: home.spending.categories.map((c) => ({ ...c, href: `${tripPath}/pool-log?category=${encodeURIComponent(c.categoryId)}` })),
  };
  // SUC-23: the latest Side expenses (already newest first). A Closed Trip with none shows no section.
  const sidePath = sideExpensesPath(tripId);
  const sideRows = (side?.sideExpenses ?? [])
    .slice(0, HOME_SIDE_EXPENSES)
    .map((s) => sideExpenseRowData(s, `${sidePath}/${encodeURIComponent(s.sideExpenseId)}?from=home`));
  const sideExpensesSlot =
    side && (side.canRecord || sideRows.length > 0) ? (
      <SideExpensesSection rows={sideRows} listHref={sidePath} addHref={side.canRecord ? `${sidePath}?side=new` : undefined} />
    ) : undefined;
  // SUC-22: "สำรองจ่ายของฉัน". Recording one opens the Advance sheet on the Pool log: any Member of a
  // Trip that takes changes (not Closed, not archived).
  const myAdvancesSlot = myAdvances ? (
    <MyAdvancesSection
      rows={myAdvances.map(myAdvanceRowData)}
      hrefFor={(advanceId) => advanceHref(tripId, advanceId, "home")}
      listHref={myAdvancesPath(tripId)}
      addHref={canRecordAdvance ? `${tripPath}/pool-log?advance=new` : undefined}
    />
  ) : undefined;
  // SUC-85: the row shows while the viewer can still pay (before the Settlement); the confirm sections show
  // whatever waits on them. Names and amounts come from the stored rows, never the URL.
  const awaitingRow = (p: NonNullable<typeof sidePayments>["awaitingMe"][number]) => ({
    paymentId: p.paymentId,
    href: paymentPath(tripId, p.paymentId),
    senderName: p.sender.displayName,
    receiverName: p.forNameOnly ? p.receiver.displayName : undefined,
    itemCount: p.itemCount,
    satang: p.satang,
  });
  const sidePaymentsOweSlot =
    sidePayments && sidePayments.canPay && sidePayments.unpaidCount > 0 && (phase === "pre-trip" || phase === "trip") ? (
      <SidePaymentsOweRow count={sidePayments.unpaidCount} satang={sidePayments.unpaidSatang} href={sidePaymentsPath(tripId)} />
    ) : undefined;
  const sidePaymentsAwaitingSlot =
    sidePayments && sidePayments.awaitingMe.length > 0 ? (
      <SidePaymentsAwaiting
        mine={sidePayments.awaitingMe.filter((p) => !p.forNameOnly).map(awaitingRow)}
        onBehalf={sidePayments.awaitingMe.filter((p) => p.forNameOnly).map(awaitingRow)}
      />
    ) : undefined;
  // SUC-19: the next three items. With a plan but nothing left from today on, the section goes.
  const itineraryPath = `${tripPath}/itinerary`;
  const nextItems = plan ? nextItinerary(plan.items, plan.startDate, plan.endDate, plan.today) : [];
  const itinerary = plan && (nextItems.length > 0 || plan.items.length === 0) ? nextItems : undefined;
  let settlementSlot;
  let closeSheet;
  let closedSettlement;
  let shareButton;
  if (settlement && !isTryAgain(settlement) && settlement.started) {
    const received = settlement.transfers.filter((x) => x.status === "received").length;
    const total = settlement.transfers.length;
    closedSettlement = { href: settlementPath(tripId), received, total };
    // SUC-42 C6, C7: one share button for the group. Counts only (SUC-77); which card is settlementShareFor's.
    if (phase === "settling" || phase === "closed") {
      const share = settlementShareFor({
        phase,
        tripName: home.trip.name,
        colors: resolveTripColors(themeKey(home.trip.look.theme)),
        statuses: settlement.transfers.map((x) => x.status),
        urls: { settlement: appUrl(settlementPath(tripId)), trip: appUrl(tripPath) },
      });
      shareButton = <ShareToGroupButton messages={share.messages} fallbackUrl={share.fallbackUrl} label={getRequestStrings().share.inGroup} />;
    }
    // SUC-28: the Trip creator closes it, from the sheet the section opens (`?close=1`).
    if (phase === "settling" && home.viewer.isCreator && close === "1") {
      closeSheet = (
        <CloseTripSheet
          tripId={tripId}
          version={settlement.version}
          open={settlement.transfers
            .filter((x) => x.status !== "received")
            .map((x) => ({ transferId: x.transferId, from: partyLabel(x.from, "from", strings.settlement), to: partyLabel(x.to, "to", strings.settlement), satang: x.satang, status: x.status === "sent" ? "sent" : "todo" }))}
          total={total}
          action={closeTripAction.bind(null, tripId)}
          closeHref={tripPath}
          openerId={CLOSE_OPENER_ID}
        />
      );
    }
  }
  // TripHome shows settlementSlot in the Settling phase only; Closed gets the row into it (closedSettlement).
  if (settlement && isTryAgain(settlement)) {
    settlementSlot = <ChangedNotice {...getRequestStrings().settlement.tryAgain} autoFocus={false} className="mt-0" />;
  } else if (settlement?.started) {
    const transfers = settlement.transfers.map((x) => uiTransferOf(tripId, x));
    // Money still to come to the viewer's own account (not the Pool wallet's): the way in to add a PromptPay.
    const receives = transfers.some((x) => x.status !== "received" && x.to.kind === "member" && x.to.isMe);
    const accountHref = `/account/promptpay?from=${encodeURIComponent(tripId)}`;
    // SUC-87: the viewer's own cards. Their receivers' details are read through the gate, masked, and only
    // while the Trip takes payments (SUC-28: a Closed or archived Trip takes no mark and shows no account).
    const pays = transfers.some((x) => x.status !== "received" && (x.from.kind === "member" ? x.from.isMe : x.from.holderIsMe));
    const pay =
      pays && !(await isClosedTripFor(ctx, tripId))
        ? { details: await payDetailsFor(ctx, tripId, settlement.transfers, today), version: settlement.version, markSentAction: markTransferSentAction.bind(null, tripId) }
        : undefined;
    settlementSlot = (
      <>
        <SettlementSection
          started
          transfers={transfers}
          listHref={settlementPath(tripId)}
          recalculatedOn={settlement.recalculatedOn ?? undefined}
          pay={pay}
          myPromptPaySlot={receives && !myAccount?.method ? <MyPromptPayRow current={null} href={accountHref} /> : undefined}
          shownAs={receives && myAccount?.method ? { method: receivingMethodText(myAccount.method, strings), changeHref: accountHref } : undefined}
        />
        {shareButton ? <div className="mt-space-5">{shareButton}</div> : null}
        <CloseTripSection
          canClose={home.viewer.isCreator}
          received={closedSettlement!.received}
          total={closedSettlement!.total}
          // starterNames: the Trip creator first (then the Money holder).
          creatorName={settlement.starterNames[0] ?? ""}
          sheetHref={home.viewer.isCreator ? `${tripPath}?close=1` : undefined}
          openerId={CLOSE_OPENER_ID}
        />
      </>
    );
  } else if (settlement) {
    settlementSlot = (
      <SettlementSection
        started={false}
        canStart={settlement.canStart}
        startAction={settlement.canStart ? startSettlementAction.bind(null, tripId) : undefined}
        starterNames={settlement.starterNames}
      />
    );
  }
  // SUC-95: only to the person whose change it is (myAccount is the signed-in person's own, read for this request).
  // One banner per screen: not on a Closed or Archived Trip, and the Left-member banner wins. /account still shows it.
  const personalWaiting = myAccount?.waiting && phase !== "closed" && !home.trip.archived && !home.viewer.isLeft ? myAccount.waiting : null;
  const duringTrip = plan !== null && plan.today >= plan.startDate && plan.today <= plan.endDate;

  return (
    <main className="flex flex-1 flex-col">
      <TripHome
        trip={{ ...home.trip, look: { ...home.trip.look, theme: themeKey(home.trip.look.theme) } }}
        phaseInfo={home.phaseInfo}
        viewer={home.viewer}
        moneyHolderName={home.moneyHolderName}
        pool={home.pool}
        collections={home.collections.map((c) => {
          // A rejected Slip shows only while the viewer still owes for it (status back to unpaid).
          const rejection = c.viewer.status === "unpaid" || c.viewer.status === "partial" ? rejections.get(c.collectionId) : undefined;
          return {
            ...c,
            viewer: rejection ? { ...c.viewer, rejection: { byName: rejection.byName, reason: rejection.reason } } : c.viewer,
            detailHref: collectionPath(c.collectionId),
            payHref: `${collectionPath(c.collectionId)}/pay`,
            slipHref: `${collectionPath(c.collectionId)}/slip?new=1`,
          };
        })}
        balance={home.myBalance}
        itinerary={itinerary}
        recentPoolLog={recent.length > 0 ? <PoolLogList entries={recent} grouping="none" /> : null}
        spendingSlot={<SpendingSection {...spending} today={today} poolLogHref={`${tripPath}/pool-log?dir=out`} />}
        sideExpensesSlot={sideExpensesSlot}
        sidePaymentsOweSlot={sidePaymentsOweSlot}
        sidePaymentsAwaitingSlot={sidePaymentsAwaitingSlot}
        myAdvancesSlot={myAdvancesSlot}
        settlementSlot={settlementSlot}
        closedSettlement={phase === "closed" ? closedSettlement : undefined}
        closedShareSlot={phase === "closed" ? shareButton : undefined}
        noTripAccount={home.noTripAccount ?? undefined}
        moneyHolderRequest={
          holderRequest ? { requestedBy: holderRequest.requestedBy, href: `${tripPath}/members#holder-request` } : undefined
        }
        approvalsSlot={
          waitingCount > 0 ? <ApprovalsBlock slips={waiting} advances={advancesWaiting} today={today} href={`${tripPath}/approvals`} /> : undefined
        }
        approvalsCount={waitingCount > 0 ? waitingCount : undefined}
        receivingAccountSlot={
          <>
            {personalWaiting ? <PersonalAccountWaitingBanner effectiveAt={personalWaiting.effectiveAt} className="mt-4" /> : null}
            <ReceivingAccountStatus tripId={tripId} waiting={accountStatus.waiting} recent={accountStatus.recent} aboveTabBar className="mt-4" />
          </>
        }
        hrefs={{
          trips: "/",
          settings: `${tripPath}/settings`,
          members: `${tripPath}/members`,
          pickHolder: `${tripPath}/members/holder`,
          balance: `${tripPath}/balance/${encodeURIComponent(home.viewer.memberId)}`,
          poolLog: `${tripPath}/pool-log`,
          newCollection: `${tripPath}/collections/new`,
          newExpense: `${tripPath}/pool-log?expense=new`,
          invite: `${tripPath}/invite`,
          itinerary: duringTrip ? `${itineraryPath}#${itineraryDayAnchor(plan.today)}` : itineraryPath,
          newItinerary: plan?.canEdit ? `${itineraryPath}?item=new` : undefined,
        }}
      />
      {closeSheet}
      {closed === "1" && phase === "closed" ? (
        <SavedToast message={strings.closeTrip.toast} clearHref={tripPath} aboveTabBar />
      ) : deletedNumber !== null ? (
        <SavedToast message={format(strings.collections.deleted, { number: deletedNumber })} aboveTabBar />
      ) : deletedAdvance === "1" ? (
        <SavedToast message={strings.advances.toast.deleted} clearHref={tripPath} aboveTabBar />
      ) : null}
    </main>
  );
}
