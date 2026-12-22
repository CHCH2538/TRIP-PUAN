import { notFound } from "next/navigation";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { bangkokToday } from "@/domain/trip-phase";
import { resolveTripColors } from "@/domain/trip-theme";
import { appUrl } from "@/server/app-url";
import { requireActor } from "@/server/auth/session";
import { getReadContext } from "@/server/data";
import { getMyPersonalAccountFor } from "@/server/data/account-promptpay";
import { listPendingAdvancesFor } from "@/server/data/advances";
import { getItineraryFor } from "@/server/data/itinerary";
import { getSettlementFor, isTryAgain } from "@/server/data/settlement";
import { getMoneyHolderRequestFor, getReceivingAccountStatusFor } from "@/server/data/pool-wallets";
import { getSidePaymentChoicesFor } from "@/server/data/side-payment-views";
import { listSlipsToReviewFor } from "@/server/data/slip-review";
import { myRejectionsFor } from "@/server/data/slips";
import { listSideExpensesFor } from "@/server/data/side-expenses";
import { getTripHomeFor } from "@/server/data/trip-home";
import { format } from "@/strings";
import { themeKey } from "../_components/look-draft";
import { MyPromptPayRow } from "../_components/my-promptpay-row";
import { receivingMethodText } from "../_components/receiving-method-text";
import { ApprovalsBlock } from "./approvals/_components/approvals-block";
import { SavedToast } from "./collections/[collectionId]/_components/saved-toast";
import { startSettlementAction } from "./settlement/actions";
import { closeTripAction } from "./settlement/close-actions";
import { SettlementSection } from "./settlement/_components/settlement-section";
import { partyLabel } from "./settlement/_components/settlement-parts";
import { settlementPath, settlementShareFor, uiTransferOf } from "./settlement/view-data";
import { ShareToGroupButton } from "./_components/share-to-group-button";
import { itineraryDayAnchor, todayItinerary } from "./itinerary/_components/itinerary-order";
import { SidePaymentsAwaiting } from "./side-payments/_components/home-sections";
import { paymentPath } from "./side-payments/paths";
import { sideExpenseRowData, sideExpensesPath } from "./side-expenses/row-data";
import { CloseTripSection } from "./_components/close-trip";
import { PersonalAccountWaitingBanner } from "./_components/personal-account-waiting-banner";
import { addExpenseOptions, ADD_EXPENSE_OPENER_ID, anyAddExpense, fromMineHref } from "./_components/add-expense";
import { AddExpenseSheet, CloseTripSheet, PreloadSheets } from "./_components/trip-home-sheets";
import { TripHome } from "./_components/trip-home";
import { ReceivingAccountStatus } from "../_components/receiving-account-status";
import { getLocale, getRequestStrings } from "@/server/locale";

/** `?deleted=<number>` from deleteCollectionAction: a Collection number (1–1000), nothing else. */
const DELETED = /^[1-9]\d{0,3}$/;
/** `?planStopped=<count>` from stopMonthlyPlanAction (SUC-109): how many months went, 0 to 24. */
const PLAN_STOPPED = /^(?:0|[1-9]\d?)$/;
/** SUC-113: how many of a no-pool Trip's bills its home shows. */
const RECENT_BILLS = 3;
/** The "ปิดทริป" link's id: focus comes back to it when the close sheet shuts. */
const CLOSE_OPENER_ID = "close-trip";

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
  const { deleted, deletedAdvance, close, closed, add, planStopped } = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  await requireActor(tripPath);
  const ctx = await getReadContext();
  const today = bangkokToday();
  // The queue is the Money holder's only (null for anyone else); rejections are the viewer's own only.
  const [home, holderRequest, queue, rejections, pendingAdvances, accountStatus, myAccount, sidePayments] = await Promise.all([
    getTripHomeFor(ctx, tripId, today),
    getMoneyHolderRequestFor(ctx, tripId),
    listSlipsToReviewFor(ctx, tripId),
    myRejectionsFor(ctx, tripId),
    // SUC-22: the waiting Advances S14 shows the viewer (canDecide: theirs to decide); null when none ever are.
    listPendingAdvancesFor(ctx, tripId),
    // SUC-62 §4: a new receiving account waiting, or one changed in the last 24 hours.
    getReceivingAccountStatusFor(ctx, tripId),
    // SUC-95: the viewer's own Personal account, for a change that waits (and the Settlement's cards, SUC-87).
    getMyPersonalAccountFor(ctx),
    // SUC-85: what the viewer owes in Side expenses (the pay box's rows), and sent Side payments waiting on them.
    getSidePaymentChoicesFor(ctx, tripId),
  ]);
  if (!home) notFound();
  // SUC-27: the Settlement, in the Settling phase (TripHome places it there); SUC-28: a Closed Trip's, read-only.
  const phase = home.phaseInfo.phase;
  // SUC-102: only today's Itinerary items, only in the Trip phase (the "วันนี้" row): no other phase reads the Itinerary.
  const plan = phase === "trip" ? await getItineraryFor(ctx, tripId, today) : null;
  // SUC-113: a no-pool Trip's latest bills, while it is open. A pool Trip's home reads nothing more.
  const bills = home.noPool && phase !== "settling" && phase !== "closed" ? await listSideExpensesFor(ctx, tripId) : null;
  const settlement = phase === "settling" || phase === "closed" ? await getSettlementFor(ctx, tripId, { today }) : null;

  const strings = getRequestStrings();
  const collectionPath = (collectionId: string) => `${tripPath}/collections/${encodeURIComponent(collectionId)}`;
  const deletedNumber = typeof deleted === "string" && DELETED.test(deleted) ? Number(deleted) : null;
  const stoppedCount = typeof planStopped === "string" && PLAN_STOPPED.test(planStopped) ? Number(planStopped) : null;
  const waiting = queue?.slips ?? [];
  // As S14: the viewer's own Advance waits for someone else, so it isn't theirs to count.
  const advancesWaiting = (pendingAdvances ?? [])
    .filter((a) => a.canDecide)
    .map((a) => ({ advanceId: a.expenseId, title: a.title, satang: a.satang, payerName: a.paidBy.displayName, recordedAt: a.recordedAt }));
  const waitingCount = waiting.length + advancesWaiting.length;
  // SUC-85: the confirm sections show whatever waits on the viewer. Names and amounts come from the stored rows, never the URL.
  const awaitingRow = (p: NonNullable<typeof sidePayments>["awaitingMe"][number]) => ({
    paymentId: p.paymentId,
    href: paymentPath(tripId, p.paymentId),
    senderName: p.sender.displayName,
    receiverName: p.forNameOnly ? p.receiver.displayName : undefined,
    itemCount: p.itemCount,
    satang: p.satang,
  });
  const sidePaymentsAwaitingSlot =
    sidePayments && sidePayments.awaitingMe.length > 0 ? (
      <SidePaymentsAwaiting
        mine={sidePayments.awaitingMe.filter((p) => !p.forNameOnly).map(awaitingRow)}
        onBehalf={sidePayments.awaitingMe.filter((p) => p.forNameOnly).map(awaitingRow)}
      />
    ) : undefined;
  // SUC-102: the "วันนี้" row, in the Trip phase only: today's items (the home shows the first two).
  const itineraryPath = `${tripPath}/itinerary`;
  const itinerary = plan && phase === "trip" ? todayItinerary(plan.items, plan.startDate, plan.endDate, plan.today) : undefined;
  let settlementSlot;
  let transfersToPay;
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
        urls: { settlement: appUrl(settlementPath(tripId)), trip: appUrl(tripPath), nextTrip: appUrl("/welcome?from=closed") },
      });
      shareButton = <ShareToGroupButton messages={share.messages} fallbackUrl={share.fallbackUrl} label={getRequestStrings().share.inGroup} className="w-full" />;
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
    transfersToPay = transfers;
    // Money still to come to the viewer's own account (not the Pool wallet's): the way in to add a PromptPay.
    const receives = transfers.some((x) => x.status !== "received" && x.to.kind === "member" && x.to.isMe);
    const accountHref = `/account/promptpay?from=${encodeURIComponent(tripId)}`;
    settlementSlot = (
      <>
        <SettlementSection
          started
          transfers={transfers}
          listHref={settlementPath(tripId)}
          recalculatedOn={settlement.recalculatedOn ?? undefined}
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
        isNoPool={home.noPool !== undefined}
      />
    );
  }
  // SUC-95: only to the person whose change it is (myAccount is the signed-in person's own, read for this request).
  // One banner per screen: not on a Closed or Archived Trip, and the Left-member banner wins. /account still shows it.
  const personalWaiting = myAccount?.waiting && phase !== "closed" && !home.trip.archived && !home.viewer.isLeft ? myAccount.waiting : null;

  // SUC-102: the "เพิ่มรายจ่าย" sheet (`?add=1`). Only the options the viewer's forms would accept (addExpenseOptions).
  const addOptions = addExpenseOptions({ viewer: home.viewer, phase, archived: home.trip.archived });
  // SUC-113: with no pool there is one kind of spending, so the button opens its form and no sheet asks.
  const spendingPath = sideExpensesPath(tripId);
  const addSheet =
    !home.noPool && add === "1" && anyAddExpense(addOptions) ? (
      <AddExpenseSheet
        options={addOptions}
        hrefs={{
          pool: fromMineHref(`${tripPath}/pool-log?expense=new`),
          advance: fromMineHref(`${tripPath}/pool-log?advance=new`),
          side: fromMineHref(`${tripPath}/side-expenses?side=new`),
        }}
        // SUC-86: with no Trip account the Trip creator holds the money meanwhile.
        holderName={home.noTripAccount?.creatorName ?? home.moneyHolderName}
        noTripAccount={Boolean(home.noTripAccount)}
        closeHref={tripPath}
        openerId={ADD_EXPENSE_OPENER_ID}
      />
    ) : null;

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
        sidePayments={sidePayments}
        transfers={transfersToPay}
        holderChanging={home.holderChanging}
        sidePaymentsAwaitingSlot={sidePaymentsAwaitingSlot}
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
        tabBadges={
          // SUC-104: only what waits on the viewer, from reads this page makes already; none when Closed, archived or Left.
          phase === "closed" || home.trip.archived || home.viewer.isLeft ? undefined : { mine: waitingCount, members: holderRequest ? 1 : 0 }
        }
        receivingAccountSlot={
          <>
            {personalWaiting ? <PersonalAccountWaitingBanner effectiveAt={personalWaiting.effectiveAt} className="mt-4" /> : null}
            <ReceivingAccountStatus tripId={tripId} waiting={accountStatus.waiting} recent={accountStatus.recent} aboveTabBar className="mt-4" />
          </>
        }
        noPool={
          home.noPool && {
            spending: home.noPool,
            bills: (bills?.sideExpenses ?? []).slice(0, RECENT_BILLS).map((s) => sideExpenseRowData(s, `${spendingPath}/${encodeURIComponent(s.sideExpenseId)}?from=home`)),
            spendingHref: spendingPath,
            ownBudgetHref: home.noPool.budget?.type === "private" && addOptions.side ? `${spendingPath}?mybudget=1` : undefined,
          }
        }
        hrefs={{
          trips: "/",
          settings: `${tripPath}/settings`,
          members: `${tripPath}/members`,
          pickHolder: `${tripPath}/members/holder`,
          balance: `${tripPath}/balance/${encodeURIComponent(home.viewer.memberId)}`,
          poolLog: `${tripPath}/pool-log`,
          newCollection: `${tripPath}/collections/new`,
          addExpense: home.noPool ? fromMineHref(`${spendingPath}?side=new`) : `${tripPath}?add=1`,
          invite: `${tripPath}/invite`,
          itinerary: plan ? `${itineraryPath}#${itineraryDayAnchor(plan.today)}` : itineraryPath,
        }}
      />
      <PreloadSheets />
      {closeSheet}
      {addSheet}
      {closed === "1" && phase === "closed" ? (
        <SavedToast message={strings.closeTrip.toast} clearHref={tripPath} aboveTabBar />
      ) : deletedNumber !== null ? (
        <SavedToast message={format(strings.collections.deleted, { number: deletedNumber })} aboveTabBar />
      ) : stoppedCount !== null ? (
        <SavedToast
          message={stoppedCount > 0 ? format(strings.collections.planStopped, { count: stoppedCount }) : strings.collections.planStoppedNone}
          clearHref={tripPath}
          aboveTabBar
        />
      ) : deletedAdvance === "1" ? (
        <SavedToast message={strings.advances.toast.deleted} clearHref={tripPath} aboveTabBar />
      ) : null}
    </main>
  );
}
