import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/tp/button-variants";
import { Icon } from "@/components/tp/icon";
import { PoolHero } from "@/components/tp/pool-hero";
import { TopBar } from "@/components/tp/top-bar";
import { bangkokToday } from "@/domain/trip-phase";
import { requireActor } from "@/server/auth/session";
import { getReadContext } from "@/server/data";
import { getNewAdvanceFor, getTakeBackFor } from "@/server/data/advances";
import { canVoidPaymentsFor, getVoidPaymentFor } from "@/server/data/payments";
import { canRecordPoolExpenseFor, getNewPoolExpenseFor } from "@/server/data/pool-expenses";
import { listConfirmedSlipsFor } from "@/server/data/confirmed-slips";
import { getPoolLogFor } from "@/server/data/pool-log";
import { acceptsSlips } from "@/server/data/settlement";
import { listSideExpensesFor } from "@/server/data/side-expenses";
import { getTripHomeFor } from "@/server/data/trip-home";
import { getTripTabBadgesFor } from "@/server/data/trip-tab-badges";
import { recordAdvanceAction, recordOwnMoneyCostAction } from "../advances/actions";
import { AdvanceForm } from "../advances/_components/advance-form";
import { PaidBySwitch } from "../advances/_components/advance-row";
import { advanceHref, advancePaybackEntry, myAdvancesPath } from "../advances/row-data";
import { themeKey } from "../../_components/look-draft";
import { poolTabFigures } from "../_components/pool-figures";
import { ShortfallBanner } from "../_components/shortfall-banner";
import { SpendingSection } from "../_components/spending/spending-section";
import { sideExpensesPath } from "../side-expenses/row-data";
import { ADD_EXPENSE_OPENER_ID, backFromMine, fromMineHref, isFromMine } from "../_components/add-expense";
import { SavedToast } from "../collections/[collectionId]/_components/saved-toast";
import { addExpenseCategoryAction, recordPoolExpenseAction } from "../expenses/actions";
import { PoolExpenseForm } from "../expenses/_components/pool-expense-form";
import { isFiltered, POOL_LOG_LIMIT, poolLogHref, poolLogMoreHref, readPoolLogFilters } from "./_components/pool-log-href";
import { OutsidePool, PoolRounds } from "./_components/pool-tab-sections";
import { PoolLogScreen } from "./_components/pool-log-screen";
import { getLocale, getRequestStrings } from "@/server/locale";
import type { TakeBackBox } from "./_components/pool-owed-box";
import { TripTabs } from "../_components/trip-tabs";
import { TakeBackSheet } from "./_components/take-back-sheet";
import { VoidPaymentSheet } from "./_components/void-payment-sheet";
import { takeBackFromPoolAction, voidPaymentAction } from "./actions";

// S12 Pool log: every Member of the Trip sees the same list; anyone else gets "not found". Search,
// filters and paging come in the URL; the data layer drops a Member, Collection or category not in the
// Trip. For the Trip creator or Money holder of an open Trip, "เพิ่มรายจ่าย" opens S11 (`?expense=new`).
// SUC-22: any Member of an open Trip records an Advance (`?advance=new`): through the Trip home's
// "สำรองจ่ายของฉัน" (every Member), or S11's "who paid" switch (the Trip creator and Money holder).
// SUC-56 M5: for the Money holder, a payment recorded by hand opens the void sheet (`?void=<paymentId>`)
// instead of its Collection; the data layer decides who may and which, and the sheet links the Collection.
export default async function PoolLogPage({ params, searchParams }: PageProps<"/trips/[tripId]/pool-log">) {
  const locale = await getLocale();
  const { tripId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const basePath = `${tripPath}/pool-log`;
  await requireActor(basePath);
  // One request context with the Trip layout, so a row or list it already read is not read again (SUC-65).
  const ctx = await getReadContext();
  const today = bangkokToday();
  const isAdding = query.expense === "new";
  const isAddingAdvance = !isAdding && query.advance === "new";
  const voiding = !isAdding && !isAddingAdvance && typeof query.void === "string" ? query.void : null;
  const isTakingBack = !isAdding && !isAddingAdvance && !voiding && query.takeback === "1";
  const [view, canRecord, form, advanceForm, canVoid, voidForm, take, home, side, badges, slips] = await Promise.all([
    getPoolLogFor(ctx, tripId, readPoolLogFilters(query)),
    canRecordPoolExpenseFor(ctx, tripId),
    isAdding ? getNewPoolExpenseFor(ctx, tripId) : null,
    // Either sheet needs it: the Money holder's "จ่ายจาก" choice on S11, and their own-money form.
    isAdding || isAddingAdvance ? getNewAdvanceFor(ctx, tripId) : null,
    canVoidPaymentsFor(ctx, tripId),
    voiding ? getVoidPaymentFor(ctx, tripId, voiding) : null,
    // SUC-84: null for everyone but the Money holder, and while the Pool wallet owes nothing.
    getTakeBackFor(ctx, tripId),
    // SUC-102: the figures, Collections and spending above the log are the Trip home's own, and the count of Side expenses.
    getTripHomeFor(ctx, tripId, today),
    listSideExpensesFor(ctx, tripId),
    // SUC-104: สมาชิก on the bar: a Money holder request waiting for the viewer (no extra read: the wallet is read already).
    getTripTabBadgesFor(ctx, tripId),
    // SUC-117: the Slips this viewer may open, for the eye on their rows (the same rows the log reads).
    listConfirmedSlipsFor(ctx, tripId),
  ]);
  if (!view || !home) notFound();
  // SUC-113: a no-pool Trip has no Pool log. An old link lands on what stands in its place.
  if (home.noPool) redirect(sideExpensesPath(tripId));
  // SUC-84: once the Settlement has started, an own-money cost is paid back in it, not taken back.
  const settlementStarted = advanceForm?.isHolder || take ? !(await acceptsSlips(ctx.db, tripId)) : false;
  // The search and filters stay on while a sheet is open and after it closes.
  const here = poolLogHref(basePath, view.filters);
  const withParam = (param: string) => `${here}${here.includes("?") ? "&" : "?"}${param}`;
  // SUC-104: a form opened from the Trip home's เพิ่มรายจ่าย sheet closes back to the Trip home, and the switch between the two keeps that.
  const fromMine = isFromMine(query.from);
  const formCloseHref = backFromMine(query.from, tripPath, here);
  const formOpenerId = fromMine ? ADD_EXPENSE_OPENER_ID : undefined;
  const switchHref = (param: string) => (fromMine ? fromMineHref(withParam(param)) : withParam(param));
  const takeBack: TakeBackBox | undefined = !take
    ? undefined
    : settlementStarted
      ? { state: "started" }
      : take.mostSatang > 0
        ? { state: "ready", href: withParam("takeback=1") }
        : { state: "empty" };
  const collectionHref = (collectionId: string) => `${tripPath}/collections/${encodeURIComponent(collectionId)}`;

  const slipOf = new Map(slips.map((s) => [s.paymentId, s.imageSrc]));

  const entries = view.entries.map((entry) =>
    entry.kind === "advanceRepayment"
      ? advancePaybackEntry(entry, advanceHref(tripId, entry.expenseId, "pool-log"))
      : entry.kind === "ownMoneyCost"
        ? { ...entry, href: advanceHref(tripId, entry.expenseId, "pool-log") }
        : entry.kind === "takeBack"
          ? // SUC-84: one row per take-back, whatever its costs; it opens nothing.
            entry
          : {
              ...entry,
              ...(entry.kind === "collectionPayment" && slipOf.has(entry.entryId) && { slipSrc: slipOf.get(entry.entryId) }),
              href:
                entry.kind === "poolExpense"
                  ? `${tripPath}/expenses/${encodeURIComponent(entry.expenseId)}`
                  : canVoid && entry.isVoidable
                    ? withParam(`void=${encodeURIComponent(entry.entryId)}`)
                    : collectionHref(entry.collection.collectionId),
            },
  );

  const canShowMore = view.hasMore && (view.filters.limit ?? POOL_LOG_LIMIT.start) < POOL_LOG_LIMIT.max;
  const t = getRequestStrings();
  const addHref = withParam("expense=new");
  const addAdvanceHref = switchHref("advance=new");
  const toast =
    query.added === "1"
      ? t.expenses.toast.added
      : query.deletedExpense === "1"
        ? t.expenses.toast.deleted
        : query.voided === "1"
          ? t.voidPayment.toast
          : query.takenBack === "1"
            ? t.poolLog.takeBack.saved
            : null;

  // SUC-102: the กองกลาง tab. Its figures and sections sit above the log; while a search or filter is on, the
  // results come first, as the totals above the log already give way to them.
  const tab = !isFiltered(view.filters);
  const phase = home.phaseInfo.phase;
  const addLink = canRecord ? (
    <Link href={addHref} scroll={false} className={buttonVariants({ variant: "secondary", size: "sm" })}>
      <Icon icon={Plus} />
      <span>{t.expenses.form.titleNew}</span>
    </Link>
  ) : undefined;
  const figures = poolTabFigures(home.phaseInfo, home.pool, t.tripHome, locale, home.noTripAccount ? t.noTripAccount.poolSub : undefined);
  // The Shortfall shows to everyone while the Trip is on, as on the Trip home; only whoever may start a Collection gets the button.
  const shortfall = phase === "trip" && home.pool.shortfallSatang > 0;
  const spending = {
    ...home.spending,
    categories: home.spending.categories.map((c) => ({ ...c, href: `${basePath}?category=${encodeURIComponent(c.categoryId)}` })),
  };

  return (
    <main className="flex flex-1 flex-col pb-28">
      <TopBar title={t.tripHome.tabs.pool} backHref={tripPath} />
      {tab ? (
        <>
          <PoolHero
            theme={themeKey(home.trip.look.theme)}
            label={figures.label}
            satang={figures.satang}
            value={figures.value}
            progress={figures.progress}
            sub={figures.sub}
            action={addLink}
            className="-mx-4 mt-space-2 px-4"
          />
          {shortfall ? (
            <ShortfallBanner
              shortfallSatang={home.pool.shortfallSatang}
              moneyHolderName={home.moneyHolderName}
              topUpHref={home.viewer.canCreateCollection ? `${tripPath}/collections/new?topUp=1` : undefined}
              className="mt-4"
            />
          ) : null}
          <PoolRounds
            rounds={home.collections.map((c) => ({
              collectionId: c.collectionId,
              name: c.name,
              dueDate: c.dueDate,
              paidCount: c.paidCount,
              memberCount: c.memberCount,
              href: collectionHref(c.collectionId),
            }))}
            newHref={home.viewer.canCreateCollection ? `${tripPath}/collections/new` : undefined}
          />
          {phase === "trip" ? <SpendingSection {...spending} today={today} poolLogHref={`${basePath}?dir=out`} /> : null}
        </>
      ) : addLink ? (
        // A reading screen: adding an expense is a round secondary, not the full-width primary. Its own row.
        <p className="m-0 mt-space-2 mb-space-4">{addLink}</p>
      ) : null}
      <PoolLogScreen
        totals={view.totals}
        entries={entries}
        owed={view.owed}
        takeBack={takeBack}
        filters={view.filters}
        filterOptions={view.filterOptions}
        match={view.match}
        basePath={basePath}
        historyHref={`${basePath}/history`}
        moreHref={canShowMore ? poolLogMoreHref(basePath, view.filters) : undefined}
      />
      {tab ? <OutsidePool sideCount={side?.sideExpenses.length ?? 0} sideHref={sideExpensesPath(tripId)} advancesHref={myAdvancesPath(tripId)} /> : null}
      {form ? (
        <PoolExpenseForm
          members={form.members}
          categories={form.categories}
          defaultCategoryId={form.defaultCategoryId}
          today={form.today}
          addCategory={form.canAddCategory ? addExpenseCategoryAction.bind(null, tripId) : undefined}
          poolSatang={form.poolSatang}
          moneyHolderName={form.moneyHolderName}
          action={recordPoolExpenseAction.bind(null, tripId)}
          closeHref={formCloseHref}
          openerId={formOpenerId}
          paidBySlot={<PaidBySwitch current="pool" otherHref={addAdvanceHref} holder={advanceForm?.isHolder ? { settlementStarted } : undefined} />}
          setHolder={form.askToSetHolder ? { href: `${tripPath}/members/holder` } : undefined}
        />
      ) : null}
      {advanceForm && isAddingAdvance ? (
        <AdvanceForm
          tripId={tripId}
          payer={advanceForm.members.find((m) => m.isViewer)!}
          members={advanceForm.members}
          categories={advanceForm.categories}
          defaultCategoryId={advanceForm.defaultCategoryId}
          today={advanceForm.today}
          approvers={advanceForm.approvers}
          addCategory={advanceForm.isCreatorOrHolder ? addExpenseCategoryAction.bind(null, tripId) : undefined}
          action={(advanceForm.isHolder ? recordOwnMoneyCostAction : recordAdvanceAction).bind(null, tripId)}
          closeHref={formCloseHref}
          openerId={formOpenerId}
          poolExpenseHref={advanceForm.isCreatorOrHolder ? switchHref("expense=new") : undefined}
          ownMoney={advanceForm.isHolder ? { settlementStarted } : undefined}
        />
      ) : null}
      {voidForm ? (
        <VoidPaymentSheet
          key={voidForm.paymentId}
          payment={voidForm}
          action={voidPaymentAction.bind(null, tripId, voidForm.paymentId)}
          closeHref={here}
          collectionHref={collectionHref(voidForm.collectionId)}
        />
      ) : null}
      {isTakingBack && take && takeBack?.state === "ready" ? (
        <TakeBackSheet take={take} action={takeBackFromPoolAction.bind(null, tripId, take.version)} closeHref={here} />
      ) : null}
      {toast ? <SavedToast message={toast} clearHref={here} aboveTabBar /> : null}
      <TripTabs tripId={tripId} phase={view.phase} current="pool" badges={{ members: badges.members }} />
    </main>
  );
}
