import { notFound } from "next/navigation";
import { formatBaht } from "@/domain/money";
import { bangkokToday } from "@/domain/trip-phase";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getAdvanceFor, type AdvanceView } from "@/server/data/advances";
import { getLocale, getRequestStrings } from "@/server/locale";
import { format } from "@/strings/format";
import { SavedToast } from "../../collections/[collectionId]/_components/saved-toast";
import { addExpenseCategoryAction, attachReceiptAction, waiveReceiptAction } from "../../expenses/actions";
import { AttachReceiptField, AttachReceiptSheet } from "../../expenses/_components/attach-receipt";
import { ExpenseReceipt } from "../../expenses/_components/receipt-section";
import type { ReceiptState } from "../../expenses/_components/receipt-src";
import { WaiveReceiptSheet } from "../../expenses/_components/receipt-waiver";
import { approveAdvanceAction, deleteAdvanceAction, recordAdvanceRepaymentAction, rejectAdvanceAction, updateAdvanceAction } from "../actions";
import { AdvanceDetail, advanceOpenerId } from "../_components/advance-detail";
import { AdvanceForm, type AdvanceFormProps } from "../_components/advance-form";
import { DeleteAdvanceSheet } from "../_components/delete-advance-sheet";
import { PayBackAdvanceSheet } from "../_components/pay-back-advance-sheet";
import { RejectAdvanceSheet } from "../_components/reject-advance-sheet";
import type { Advance } from "../_components/types";

// SUC-22 Advance detail. A waiting or rejected Advance: its payer, the Money holder (who decides it) and
// the Trip creator (who only reads it; ADR 0009 section 5); approved: every Member. Anyone else (or a Pool expense's ID, or another Trip's) gets "not found".
// The sheets open from the query, each only for whoever the data layer says may use it:
// `?edit=1`, `?delete=1`, `?reject=1`, `?payBack=1`, and SUC-21's `?receipt=1` / `?waive=1`.
// Every action on it is bound to the version read here: if it changed meanwhile, the screen says so.
// One-time toasts: `?sent=1`, `?edited=1`, `?resent=1`, `?approved=1`, `?rejected=1`, `?paidBack=<id>`.
// `?from=home|approvals|pool-log` sends Back where the person came from (else the Trip home).
export default async function AdvancePage({ params, searchParams }: PageProps<"/trips/[tripId]/advances/[advanceId]">) {
  await getLocale();
  const { tripId, advanceId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const path = `${tripPath}/advances/${encodeURIComponent(advanceId)}`;
  await requireActor(path);
  const view = await getAdvanceFor(await getDataContext(), tripId, advanceId);
  if (!view) notFound();

  const { advance, version } = view;
  const id = advance.expenseId;
  const back = backTarget(tripPath, query.from);
  // Keep `from` on the sheets' links, so closing one still knows the way back.
  const withFrom = (extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ ...back.query, ...extra }).toString();
    return q ? `${path}?${q}` : path;
  };
  const asked = (key: string) => query[key] === "1";
  const approved = advance.status === "approved";
  const form = view.canEdit ? view.form : null;
  const isEditing = form !== null && asked("edit");
  const isDeleting = view.canDelete && asked("delete");
  const isRejecting = view.canDecide && asked("reject");
  const isPayingBack = view.canRepay && asked("payBack");
  // An approved Advance's Receipt is what it was approved on: nothing to attach or waive.
  // SUC-84: an own-money cost's Receipt can be attached after it counts; nobody waives an approved one's.
  const canAttach = view.canAttachReceipt && (!approved || Boolean(advance.ownMoney));
  const canWaive = view.canWaiveReceipt && !approved;
  const isAttaching = canAttach && asked("receipt");
  const isWaiving = canWaive && asked("waive");
  const shown = toUiAdvance(view);
  const toast = toastText(view, query);
  const attachAction = attachReceiptAction.bind(null, tripId, id);
  const receiptAlt = { src: advance.receipt?.imageSrc, expenseTitle: advance.title };

  return (
    <main className="flex flex-1 flex-col pb-8">
      <AdvanceDetail
        tripId={tripId}
        advance={shown}
        approvers={view.approvers}
        // Never on the viewer's own Advance: canDecide is false for its payer.
        decide={
          view.canDecide
            ? {
                approveAction: approveAdvanceAction.bind(null, tripId, id, version, "detail"),
                rejectHref: withFrom({ reject: "1" }),
                hasReceiptOrWaiver: view.hasReceiptOrWaiver,
              }
            : undefined
        }
        // Never on the Money holder's own Advance: canRepay is false for its payer.
        payBackHref={view.canRepay ? withFrom({ payBack: "1" }) : undefined}
        manage={
          view.canEdit
            ? { editHref: withFrom({ edit: "1" }), deleteHref: view.canDelete ? withFrom({ delete: "1" }) : undefined }
            : undefined
        }
        historyHref={`${tripPath}/pool-log/history?record=${encodeURIComponent(id)}`}
        backHref={back.href}
        lockedLine={lockedLineOf(view)}
        receiptSlot={
          <ExpenseReceipt
            receipt={receiptState(advance)}
            expenseTitle={advance.title}
            attachHref={canAttach ? withFrom({ receipt: "1" }) : undefined}
            waive={canWaive ? { href: withFrom({ waive: "1" }), openerId: WAIVE_OPENER_ID } : undefined}
          />
        }
      />
      {isEditing ? (
        <AdvanceForm
          tripId={tripId}
          payer={advance.paidBy}
          members={form.members}
          categories={form.categories}
          defaultCategoryId={form.defaultCategoryId}
          today={form.today}
          initial={form.initial}
          editing={editingOf(view)}
          approvers={view.approvers}
          addCategory={form.canAddCategory ? addExpenseCategoryAction.bind(null, tripId) : undefined}
          action={updateAdvanceAction.bind(null, tripId, id, version)}
          closeHref={withFrom()}
          receiptSlot={canAttach ? <AttachReceiptField action={attachAction} {...receiptAlt} /> : undefined}
        />
      ) : null}
      {isDeleting ? (
        <DeleteAdvanceSheet
          tripId={tripId}
          advance={{ advanceId: id, title: advance.title, satang: advance.satang, paidBy: advance.paidBy }}
          counted={approved}
          action={deleteAdvanceAction.bind(null, tripId, id, version)}
          closeHref={withFrom()}
        />
      ) : null}
      {isRejecting ? (
        <RejectAdvanceSheet
          tripId={tripId}
          advance={{ advanceId: id, title: advance.title, satang: advance.satang, paidBy: advance.paidBy, category: advance.category }}
          deciderName={view.viewer.displayName}
          action={rejectAdvanceAction.bind(null, tripId, id, version, "detail")}
          closeHref={withFrom()}
          openerId={advanceOpenerId.reject(id)}
        />
      ) : null}
      {isPayingBack ? (
        <PayBackAdvanceSheet
          tripId={tripId}
          advance={{ advanceId: id, title: advance.title, paidBy: advance.paidBy }}
          owedSatang={advance.owedSatang}
          today={bangkokToday()}
          action={recordAdvanceRepaymentAction.bind(null, tripId, id, version)}
          closeHref={withFrom()}
          openerId={advanceOpenerId.payBack(id)}
        />
      ) : null}
      {isAttaching ? <AttachReceiptSheet action={attachAction} {...receiptAlt} closeHref={withFrom()} /> : null}
      {isWaiving ? (
        <WaiveReceiptSheet
          tripId={tripId}
          expense={{ expenseId: id, title: advance.title, satang: advance.satang }}
          viewer={view.viewer}
          action={waiveReceiptAction.bind(null, tripId, id)}
          closeHref={withFrom()}
          openerId={WAIVE_OPENER_ID}
        />
      ) : null}
      {toast ? <SavedToast message={toast} clearHref={withFrom()} /> : null}
    </main>
  );
}

const WAIVE_OPENER_ID = "waive-receipt";
const FROM = { home: "", approvals: "/approvals", "pool-log": "/pool-log" } as const;

/** Where Back goes, and the query that keeps it. Anything unexpected falls back to the Trip home. */
function backTarget(tripPath: string, from: unknown): { href: string; query: Record<string, string> } {
  if (typeof from === "string" && Object.hasOwn(FROM, from)) return { href: `${tripPath}${FROM[from as keyof typeof FROM]}`, query: { from } };
  return { href: tripPath, query: {} };
}

/** The data layer's Advance as the detail draws it. Paid back in part or in full comes from the paybacks. */
function toUiAdvance({ advance }: AdvanceView): Advance {
  // Who decided, by name only (as a Receipt waiver): the detail never adds "(ฉัน)" to it.
  const decidedBy = { memberId: "", displayName: advance.decision?.byName ?? "" };
  const decidedAt = advance.decision?.at ?? advance.recordedAt;
  const decision: Advance["decision"] =
    advance.status === "approved"
      ? {
          status: "approved",
          decidedBy,
          decidedAt,
          paybacks: advance.repayments.map((r) => ({
            paybackId: r.repaymentId,
            satang: r.satang,
            paidOn: r.paidOn,
            recordedBy: r.recordedBy,
            ...(r.method && { method: r.method }),
            ...(r.note && { note: r.note }),
            ...(r.takeBack && { takeBack: true as const }),
          })),
        }
      : advance.status === "rejected"
        ? { status: "rejected", decidedBy, decidedAt, ...(advance.decision?.reason ? { reason: advance.decision.reason } : {}) }
        : { status: "pending" };
  return {
    advanceId: advance.expenseId,
    title: advance.title,
    satang: advance.satang,
    spentOn: advance.spentOn,
    category: advance.category,
    ...(advance.note ? { note: advance.note } : {}),
    paidBy: advance.paidBy,
    recordedAt: advance.recordedAt,
    isEdited: advance.isEdited,
    shares: advance.shares,
    chargedToAll: advance.chargedToAll,
    decision,
    ...(advance.ownMoney ? { ownMoney: true, hasNoReceipt: !advance.receipt } : {}),
  };
}

/** An own-money cost this viewer can't change: who can (SUC-84, ADR 0009 section 3). */
function lockedLineOf({ advance, canEdit, viewer }: AdvanceView): string | undefined {
  if (!advance.ownMoney || canEdit) return undefined;
  const d = getRequestStrings().advances.detail;
  // The payer still holds the money: they alone. Otherwise the payer is barred, and the line says why.
  if (advance.ownMoneyChange === "payer") return format(d.ownMoneyLocked, { name: advance.paidBy.displayName });
  if (advance.paidBy.memberId === viewer.memberId) return d.ownMoneyLockedMine;
  return advance.payerIsCreator ? d.ownMoneyLockedHolder : d.ownMoneyLockedManagers;
}

function editingOf({ advance }: AdvanceView): AdvanceFormProps["editing"] {
  if (advance.status === "rejected") {
    return { status: "rejected", decidedByName: advance.decision?.byName ?? "", ...(advance.decision?.reason ? { reason: advance.decision.reason } : {}) };
  }
  return { status: advance.status };
}

/** As the Pool expense: a photo wins over a waiver; who waived it by name only. */
function receiptState(advance: AdvanceView["advance"]): ReceiptState {
  if (advance.receipt) return { kind: "attached", src: advance.receipt.imageSrc };
  if (advance.receiptWaiver) return { kind: "waived", by: { memberId: "", displayName: advance.receiptWaiver.byName }, at: advance.receiptWaiver.at };
  return { kind: "missing" };
}

/** The one-time line after an action. The query only names what happened; the words come from the records. */
function toastText({ advance }: AdvanceView, query: Record<string, string | string[] | undefined>): string | null {
  const t = getRequestStrings().advances.toast;
  const name = advance.paidBy.displayName;
  if (query.sent === "1") return t.sent;
  if (query.resent === "1") return t.resent;
  if (query.edited === "1") return t.edited;
  if (query.approved === "1" && advance.status === "approved") return format(t.approved, { name, amount: formatBaht(advance.satang) });
  if (query.rejected === "1" && advance.status === "rejected") return format(t.rejected, { name });
  if (typeof query.paidBack === "string") {
    const repayment = advance.repayments.find((r) => r.repaymentId === query.paidBack);
    if (repayment) return format(t.paidBack, { name, amount: formatBaht(repayment.satang) });
  }
  return null;
}
