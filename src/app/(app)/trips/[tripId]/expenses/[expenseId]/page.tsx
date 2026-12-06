import { notFound } from "next/navigation";
import { SavedToast } from "../../collections/[collectionId]/_components/saved-toast";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getPoolExpenseFor, type PoolExpenseView } from "@/server/data/pool-expenses";
import {
  addExpenseCategoryAction,
  attachReceiptAction,
  deletePoolExpenseAction,
  updatePoolExpenseAction,
  waiveReceiptAction,
} from "../actions";
import { AttachReceiptField, AttachReceiptSheet } from "../_components/attach-receipt";
import { DeleteExpenseSheet } from "../_components/delete-expense-sheet";
import { ExpenseDetail } from "../_components/expense-detail";
import { PoolExpenseForm } from "../_components/pool-expense-form";
import { ExpenseReceipt } from "../_components/receipt-section";
import type { ReceiptState } from "../_components/receipt-src";
import { WaiveReceiptSheet } from "../_components/receipt-waiver";
import { getLocale, getRequestStrings } from "@/server/locale";

// S13 Expense detail: every Member of the Trip sees it; anyone else (or another Trip's expense) gets
// "not found". For the Trip creator or Money holder of an open Trip: `?edit=1` opens the S11 edit
// sheet and `?delete=1` the delete step. `?from=home` or `?from=balance&member=<id>` sends Back where the
// person came from (else the Pool log); `?edited=1` shows the one-time "saved" toast.
// SUC-21 Receipt: `?receipt=1` opens the attach sheet for whoever may attach; `?waive=1` the waiver
// confirm for the Trip creator or Money holder. The photo is only ever the Members-only image route.
export default async function ExpensePage({ params, searchParams }: PageProps<"/trips/[tripId]/expenses/[expenseId]">) {
  await getLocale();
  const { tripId, expenseId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const path = `${tripPath}/expenses/${encodeURIComponent(expenseId)}`;
  await requireActor(path);
  const view = await getPoolExpenseFor(await getDataContext(), tripId, expenseId);
  if (!view) notFound();

  const { expense, form } = view;
  const isEditing = form !== null && query.edit === "1";
  const isDeleting = view.canManage && query.delete === "1";
  const isAttaching = view.canAttachReceipt && query.receipt === "1";
  // canWaiveReceipt implies the edit form, which lists the viewer: their name goes in the preview line.
  const waiver = view.canWaiveReceipt ? form?.members.find((m) => m.isViewer) : undefined;
  const isWaiving = waiver !== undefined && query.waive === "1";
  const back = backTarget(tripPath, query);
  // Keep `from` on the sheets' links, so closing one still knows the way back.
  const withFrom = (extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ ...back.query, ...extra }).toString();
    return q ? `${path}?${q}` : path;
  };

  return (
    <main className="flex flex-1 flex-col pb-8">
      <ExpenseDetail
        expense={expense}
        manage={view.canManage ? { editHref: withFrom({ edit: "1" }), deleteHref: withFrom({ delete: "1" }) } : undefined}
        historyHref={`${tripPath}/pool-log/history?record=${encodeURIComponent(expense.expenseId)}`}
        backHref={back.href}
        receiptSlot={
          <ExpenseReceipt
            receipt={receiptState(expense)}
            expenseTitle={expense.title}
            attachHref={view.canAttachReceipt ? withFrom({ receipt: "1" }) : undefined}
            waive={waiver ? { href: withFrom({ waive: "1" }), openerId: WAIVE_OPENER_ID } : undefined}
          />
        }
      />
      {isEditing ? (
        <PoolExpenseForm
          // A new version (after the changed notice reloads) mounts a fresh form with the latest values.
          key={view.version}
          members={form.members}
          categories={form.categories}
          defaultCategoryId={form.defaultCategoryId}
          today={form.today}
          initial={form.initial}
          addCategory={form.canAddCategory ? addExpenseCategoryAction.bind(null, tripId) : undefined}
          poolSatang={form.poolSatang}
          moneyHolderName={form.moneyHolderName}
          action={updatePoolExpenseAction.bind(null, tripId, expenseId, view.version)}
          closeHref={withFrom()}
          receiptSlot={
            view.canAttachReceipt ? (
              <AttachReceiptField
                action={attachReceiptAction.bind(null, tripId, expenseId)}
                src={expense.receipt?.imageSrc}
                expenseTitle={expense.title}
              />
            ) : undefined
          }
        />
      ) : null}
      {isAttaching ? (
        <AttachReceiptSheet
          action={attachReceiptAction.bind(null, tripId, expenseId)}
          src={expense.receipt?.imageSrc}
          expenseTitle={expense.title}
          closeHref={withFrom()}
        />
      ) : null}
      {isWaiving ? (
        <WaiveReceiptSheet
          tripId={tripId}
          expense={{ expenseId: expense.expenseId, title: expense.title, satang: expense.satang }}
          viewer={waiver}
          action={waiveReceiptAction.bind(null, tripId, expenseId)}
          closeHref={withFrom()}
          openerId={WAIVE_OPENER_ID}
        />
      ) : null}
      {isDeleting ? (
        <DeleteExpenseSheet
          expense={{ expenseId: expense.expenseId, title: expense.title, satang: expense.satang }}
          action={deletePoolExpenseAction.bind(null, tripId, expenseId)}
          closeHref={withFrom()}
        />
      ) : null}
      {query.edited === "1" ? <SavedToast message={getRequestStrings().expenses.toast.edited} clearHref={withFrom()} /> : null}
    </main>
  );
}

const ID = /^[A-Za-z0-9._-]{1,64}$/;
const WAIVE_OPENER_ID = "waive-receipt";

/**
 * The Receipt facts as ExpenseReceipt shows them. A photo wins over a waiver (attaching after a waiver
 * is allowed). No undo is passed: SUC-21 has no way to take a waiver back.
 */
function receiptState(expense: PoolExpenseView["expense"]): ReceiptState {
  if (expense.receipt) return { kind: "attached", src: expense.receipt.imageSrc };
  if (expense.receiptWaiver) {
    // The data layer gives who waived it by name (their name now, or "name (left)"), never with "(ฉัน)".
    return { kind: "waived", by: { memberId: "", displayName: expense.receiptWaiver.byName }, at: expense.receiptWaiver.at };
  }
  return { kind: "missing" };
}

/** Where Back goes, and the query that keeps it. Anything unexpected falls back to the Pool log. */
function backTarget(tripPath: string, query: Record<string, string | string[] | undefined>): { href: string; query: Record<string, string> } {
  if (query.from === "home") return { href: tripPath, query: { from: "home" } };
  if (query.from === "balance" && typeof query.member === "string" && ID.test(query.member)) {
    return { href: `${tripPath}/balance/${encodeURIComponent(query.member)}`, query: { from: "balance", member: query.member } };
  }
  return { href: `${tripPath}/pool-log`, query: {} };
}
