import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { buttonVariants, Icon, TopBar } from "@/components/tp";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getNewAdvanceFor, getTakeBackFor } from "@/server/data/advances";
import { canVoidPaymentsFor, getVoidPaymentFor } from "@/server/data/payments";
import { canRecordPoolExpenseFor, getNewPoolExpenseFor } from "@/server/data/pool-expenses";
import { getPoolLogFor } from "@/server/data/pool-log";
import { acceptsSlips } from "@/server/data/settlement";
import { recordAdvanceAction, recordOwnMoneyCostAction } from "../advances/actions";
import { AdvanceForm } from "../advances/_components/advance-form";
import { PaidBySwitch } from "../advances/_components/advance-row";
import { advanceHref, advancePaybackEntry } from "../advances/row-data";
import { SavedToast } from "../collections/[collectionId]/_components/saved-toast";
import { addExpenseCategoryAction, recordPoolExpenseAction } from "../expenses/actions";
import { PoolExpenseForm } from "../expenses/_components/pool-expense-form";
import { POOL_LOG_LIMIT, poolLogHref, poolLogMoreHref, readPoolLogFilters } from "./_components/pool-log-href";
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
  await getLocale();
  const { tripId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const basePath = `${tripPath}/pool-log`;
  await requireActor(basePath);
  const ctx = await getDataContext();
  const isAdding = query.expense === "new";
  const isAddingAdvance = !isAdding && query.advance === "new";
  const voiding = !isAdding && !isAddingAdvance && typeof query.void === "string" ? query.void : null;
  const isTakingBack = !isAdding && !isAddingAdvance && !voiding && query.takeback === "1";
  const [view, canRecord, form, advanceForm, canVoid, voidForm, take] = await Promise.all([
    getPoolLogFor(ctx, tripId, readPoolLogFilters(query)),
    canRecordPoolExpenseFor(ctx, tripId),
    isAdding ? getNewPoolExpenseFor(ctx, tripId) : null,
    // Either sheet needs it: the Money holder's "จ่ายจาก" choice on S11, and their own-money form.
    isAdding || isAddingAdvance ? getNewAdvanceFor(ctx, tripId) : null,
    canVoidPaymentsFor(ctx, tripId),
    voiding ? getVoidPaymentFor(ctx, tripId, voiding) : null,
    // SUC-84: null for everyone but the Money holder, and while the Pool wallet owes nothing.
    getTakeBackFor(ctx, tripId),
  ]);
  if (!view) notFound();
  // SUC-84: once the Settlement has started, an own-money cost is paid back in it, not taken back.
  const settlementStarted = advanceForm?.isHolder || take ? !(await acceptsSlips(ctx.db, tripId)) : false;
  // The search and filters stay on while a sheet is open and after it closes.
  const here = poolLogHref(basePath, view.filters);
  const withParam = (param: string) => `${here}${here.includes("?") ? "&" : "?"}${param}`;
  const takeBack: TakeBackBox | undefined = !take
    ? undefined
    : settlementStarted
      ? { state: "started" }
      : take.mostSatang > 0
        ? { state: "ready", href: withParam("takeback=1") }
        : { state: "empty" };
  const collectionHref = (collectionId: string) => `${tripPath}/collections/${encodeURIComponent(collectionId)}`;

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
  const addAdvanceHref = withParam("advance=new");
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

  return (
    <main className="flex flex-1 flex-col pb-28">
      <TopBar title={t.poolLog.title} backHref={tripPath} />
      {/* A reading screen: adding an expense is a round secondary, as on the Trip home's Pool block, not
          the full-width primary (no offset block to collide with the totals). Its own row, clear of both. */}
      {canRecord ? (
        <p className="m-0 mt-space-2 mb-space-4">
          <Link href={addHref} scroll={false} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Icon icon={Plus} />
            <span>{t.expenses.form.titleNew}</span>
          </Link>
        </p>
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
          closeHref={here}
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
          closeHref={here}
          poolExpenseHref={advanceForm.isCreatorOrHolder ? addHref : undefined}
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
      <TripTabs tripId={tripId} phase={view.phase} current="pool" />
    </main>
  );
}
