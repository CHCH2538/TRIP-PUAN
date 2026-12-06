import { notFound } from "next/navigation";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getNewSideExpenseFor, listSideExpensesFor } from "@/server/data/side-expenses";
import { SavedToast } from "../collections/[collectionId]/_components/saved-toast";
import { recordSideExpenseAction } from "./actions";
import { SideExpenseForm } from "./_components/side-expense-form";
import { SIDE_ADD_ID, SideExpensesScreen } from "./_components/side-expense-list";
import { ADD_EXPENSE_OPENER_ID, backFromMine, isFromMine } from "../_components/add-expense";
import { sideExpenseRowData, sideExpensesPath } from "./row-data";
import { getLocale, getRequestStrings } from "@/server/locale";

// SUC-23 Side expenses: every Member of the Trip sees every one; anyone else gets "not found". Any
// Member of an open Trip records one: `?side=new` opens the form. `?added=1` and `?deletedSide=1` show
// the one-time toasts the actions redirect with.
export default async function SideExpensesPage({ params, searchParams }: PageProps<"/trips/[tripId]/side-expenses">) {
  await getLocale();
  const { tripId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const listPath = sideExpensesPath(tripId);
  await requireActor(listPath);
  const ctx = await getDataContext();
  const [view, form] = await Promise.all([listSideExpensesFor(ctx, tripId), query.side === "new" ? getNewSideExpenseFor(ctx, tripId) : null]);
  if (!view) notFound();

  const t = getRequestStrings().sideExpenses.toast;
  const rows = view.sideExpenses.map((s) => sideExpenseRowData(s, `${listPath}/${encodeURIComponent(s.sideExpenseId)}`));
  const toast = query.added === "1" ? t.added : query.deletedSide === "1" ? t.deleted : null;

  return (
    <main className="flex flex-1 flex-col pb-8">
      <SideExpensesScreen
        rows={rows}
        backHref={tripPath}
        addHref={view.canRecord ? `${listPath}?side=new` : undefined}
        closed={!view.canRecord}
      />
      {form ? (
        <SideExpenseForm
          tripId={tripId}
          members={form.members}
          categories={form.categories}
          defaultCategoryId={form.defaultCategoryId}
          today={form.today}
          action={recordSideExpenseAction.bind(null, tripId)}
          closeHref={backFromMine(query.from, tripPath, listPath)}
          openerId={isFromMine(query.from) ? ADD_EXPENSE_OPENER_ID : SIDE_ADD_ID}
        />
      ) : null}
      {toast ? <SavedToast message={toast} clearHref={listPath} /> : null}
    </main>
  );
}
