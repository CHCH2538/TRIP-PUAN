import { notFound } from "next/navigation";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getSideExpenseFor } from "@/server/data/side-expenses";
import { getSideExpensePaymentStateFor } from "@/server/data/side-payment-views";
import { CancelOnDetail } from "../../side-payments/_components/cancel-on-detail";
import { cancelSidePaymentAction } from "../../side-payments/actions";
import { SavedToast } from "../../collections/[collectionId]/_components/saved-toast";
import { deleteSideExpenseAction, updateSideExpenseAction } from "../actions";
import { DeleteSideExpenseSheet, PreloadSheets, SideExpenseForm } from "../_components/detail-sheets";
import { SIDE_DELETE_ID, SIDE_EDIT_ID, SideExpenseDetail } from "../_components/side-expense-detail";
import { sideExpensesPath } from "../row-data";
import { getLocale, getRequestStrings } from "@/server/locale";

// SUC-23 Side expense detail: every Member of the Trip sees it; anyone else (or another Trip's) gets
// "not found". Only the Member who recorded it, while the Trip accepts changes, gets `?edit=1` (the form)
// and `?delete=1` (the confirm step); the server checks again on save. `?from=home` sends Back to the
// Trip home (else the list); `?edited=1` shows the one-time "saved" toast.
export default async function SideExpensePage({ params, searchParams }: PageProps<"/trips/[tripId]/side-expenses/[sideExpenseId]">) {
  await getLocale();
  const { tripId, sideExpenseId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const listPath = sideExpensesPath(tripId);
  const path = `${listPath}/${encodeURIComponent(sideExpenseId)}`;
  await requireActor(path);
  const ctx = await getDataContext();
  const [view, paymentState] = await Promise.all([getSideExpenseFor(ctx, tripId, sideExpenseId), getSideExpensePaymentStateFor(ctx, tripId, sideExpenseId)]);
  if (!view) notFound();

  const { sideExpense, form, isNoPool = false } = view;
  const canManage = sideExpense.canManage;
  const fromHome = query.from === "home";
  // Keep `from` on the sheets' links, so closing one still knows the way back.
  const withFrom = (extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ ...(fromHome ? { from: "home" } : {}), ...extra }).toString();
    return q ? `${path}?${q}` : path;
  };

  return (
    <main className="flex flex-1 flex-col pb-8">
      <SideExpenseDetail
        sideExpense={sideExpense}
        manage={canManage ? { editHref: withFrom({ edit: "1" }), deleteHref: withFrom({ delete: "1" }) } : undefined}
        closed={!view.canRecord}
        isNoPool={isNoPool}
        // No historyHref: no Side expense history screen yet (the Pool log's Change history leaves Side
        // expenses out), so no link that would only land on the Trip home (SUC-73).
        backHref={fromHome ? tripPath : listPath}
        payments={paymentState ? { lock: paymentState.lock, shares: paymentState.shares } : undefined}
        cancelSlot={
          paymentState && paymentState.cancels.length > 0 && view.canRecord ? (
            <CancelOnDetail cancels={paymentState.cancels} action={cancelSidePaymentAction.bind(null, tripId)} sideExpenseId={sideExpenseId} />
          ) : undefined
        }
      />
      <PreloadSheets />
      {form && query.edit === "1" ? (
        <SideExpenseForm
          tripId={tripId}
          members={form.members}
          categories={form.categories}
          defaultCategoryId={form.defaultCategoryId}
          today={form.today}
          initial={form.initial}
          noPool={form.noPool}
          action={updateSideExpenseAction.bind(null, tripId, sideExpenseId)}
          closeHref={withFrom()}
          openerId={SIDE_EDIT_ID}
        />
      ) : null}
      {canManage && query.delete === "1" ? (
        <DeleteSideExpenseSheet
          tripId={tripId}
          sideExpense={{ sideExpenseId, title: sideExpense.title, satang: sideExpense.satang, shareCount: sideExpense.shareCount }}
          action={deleteSideExpenseAction.bind(null, tripId, sideExpenseId)}
          closeHref={withFrom()}
          openerId={SIDE_DELETE_ID}
          isNoPool={isNoPool}
        />
      ) : null}
      {query.edited === "1" ? (
        <SavedToast message={getRequestStrings().sideExpenses.toast.edited} clearHref={withFrom()} />
      ) : query.cancelled === "1" ? (
        // SUC-85: the receiver cancelled a Side payment here, to edit this Side expense.
        <SavedToast message={getRequestStrings().sidePayments.cancel.toastReceiver} clearHref={withFrom()} />
      ) : null}
    </main>
  );
}
