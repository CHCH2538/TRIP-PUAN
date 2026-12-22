import { notFound } from "next/navigation";
import { requireActor } from "@/server/auth/session";
import { bangkokToday } from "@/domain/trip-phase";
import { getReadContext } from "@/server/data";
import { getNewSideExpenseFor, listSideExpensesFor } from "@/server/data/side-expenses";
import { getTripSpendingFor } from "@/server/data/trip-spending";
import { SavedToast } from "../collections/[collectionId]/_components/saved-toast";
import { recordSideExpenseAction, setMyBudgetAction } from "./actions";
import { MyBudgetSheet, PreloadSheets, SideExpenseForm } from "./_components/list-sheets";
import { SpendingScreen } from "./_components/spending-screen";
import { SIDE_ADD_ID, SideExpensesScreen } from "./_components/side-expense-list";
import { OWN_BUDGET_ID } from "../_components/budget-line";
import { TripTabs } from "../_components/trip-tabs";
import { ADD_EXPENSE_OPENER_ID, backFromMine, isFromMine } from "../_components/add-expense";
import { sideExpenseRowData, sideExpensesPath } from "./row-data";
import { getLocale, getRequestStrings } from "@/server/locale";

// SUC-23 Side expenses: every Member of the Trip sees every one; anyone else gets "not found". Any
// Member of an open Trip records one: `?side=new` opens the form. `?added=1` and `?deletedSide=1` show
// the one-time toasts the actions redirect with.
// SUC-113: on a no-pool Trip this is the รายจ่าย tab: the budget line and the bills by day, `?view=chart`
// the charts, `?mybudget=1` the viewer's own private budget.
export default async function SideExpensesPage({ params, searchParams }: PageProps<"/trips/[tripId]/side-expenses">) {
  await getLocale();
  const { tripId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const listPath = sideExpensesPath(tripId);
  await requireActor(listPath);
  // Deduped: the no-pool figures read the rows the list reads already.
  const ctx = await getReadContext();
  const [view, form, spending] = await Promise.all([
    listSideExpensesFor(ctx, tripId),
    query.side === "new" ? getNewSideExpenseFor(ctx, tripId) : null,
    getTripSpendingFor(ctx, tripId),
  ]);
  if (!view) notFound();

  const strings = getRequestStrings();
  const t = spending ? strings.noPool.spending.toast : strings.sideExpenses.toast;
  const rows = view.sideExpenses.map((s) => sideExpenseRowData(s, `${listPath}/${encodeURIComponent(s.sideExpenseId)}`));
  const toast = query.added === "1" ? t.added : query.deletedSide === "1" ? t.deleted : spending && query.budgetSaved === "1" ? strings.tripMoney.budget.saved : null;
  const addHref = view.canRecord ? `${listPath}?side=new` : undefined;

  return (
    <main className={spending ? "flex flex-1 flex-col pb-28" : "flex flex-1 flex-col pb-8"}>
      {spending ? (
        <SpendingScreen
          rows={rows}
          hiddenBills={view.hiddenBills ?? []}
          spending={spending}
          view={query.view === "chart" ? "chart" : "bills"}
          today={bangkokToday()}
          basePath={listPath}
          backHref={tripPath}
          addHref={addHref}
          ownBudgetHref={spending.canSetOwnBudget ? `${listPath}?mybudget=1` : undefined}
          closed={!view.canRecord}
        />
      ) : (
        <SideExpensesScreen rows={rows} backHref={tripPath} addHref={addHref} closed={!view.canRecord} />
      )}
      <PreloadSheets />
      {form ? (
        <SideExpenseForm
          tripId={tripId}
          members={form.members}
          categories={form.categories}
          defaultCategoryId={form.defaultCategoryId}
          today={form.today}
          noPool={form.noPool}
          action={recordSideExpenseAction.bind(null, tripId)}
          closeHref={backFromMine(query.from, tripPath, listPath)}
          openerId={isFromMine(query.from) ? ADD_EXPENSE_OPENER_ID : SIDE_ADD_ID}
        />
      ) : null}
      {spending?.canSetOwnBudget && spending.budget?.type === "private" && query.mybudget === "1" ? (
        <MyBudgetSheet satang={spending.budget.satang} action={setMyBudgetAction.bind(null, tripId)} closeHref={listPath} openerId={OWN_BUDGET_ID} />
      ) : null}
      {toast ? <SavedToast message={toast} clearHref={listPath} aboveTabBar={spending !== null} /> : null}
      {spending ? <TripTabs tripId={tripId} phase={spending.phase} current="pool" isNoPool /> : null}
    </main>
  );
}
