import Link from "next/link";
import { redirect } from "next/navigation";
import { Check } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { ResultState } from "@/components/tp/result-state";
import { Section } from "@/components/tp/section";
import { TopBar } from "@/components/tp/top-bar";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatBaht } from "@/domain/money";
import { formatTime } from "@/domain/dates";
import { bangkokToday } from "@/domain/trip-phase";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getLocale, getRequestStrings } from "@/server/locale";
import { getAdvanceFor, listPendingAdvancesFor, type PendingAdvance } from "@/server/data/advances";
import { getSlipDecisionFor, listSlipsToReviewFor } from "@/server/data/slip-review";
import { format } from "@/strings/format";
import { CelebrationShare } from "../_components/celebration-share";
import { loadCelebrationShare } from "../_components/load-celebration-share";
import { approveAdvanceAction, rejectAdvanceAction } from "../advances/actions";
import { advanceOpenerId } from "../advances/_components/advance-detail";
import { RejectAdvanceSheet } from "../advances/_components/reject-advance-sheet";
import { advanceHref } from "../advances/row-data";
import { SavedToast } from "../collections/[collectionId]/_components/saved-toast";
import { splitLine } from "../expenses/_components/expense-format";
import { ReceiptThumb } from "../expenses/_components/receipt-viewer";
import { AdvanceQueue, type AdvanceToReview } from "./_components/advance-card";
import { ConfirmSlipSheet } from "./_components/confirm-slip-sheet";
import { decisionToastText } from "./_components/decision-toast";
import { RejectSlipSheet } from "./_components/reject-slip-sheet";
import { slipBlocker } from "./_components/slip-blocker";
import { SlipCard, slipOpenerId } from "./_components/slip-card";
import { confirmSlipAction, rejectSlipAction } from "./actions";

// S14 Approvals: the Money holder's queue of waiting Slips, oldest first, then (SUC-22) the Advances
// waiting for the viewer's approval: only the Money holder decides them, never their own (ADR 0009
// section 5, listPendingAdvancesFor). The Trip creator opens this page too and finds none to decide.
// Anyone else goes to the Trip home. `?confirm=<slipId>` opens the amount sheet, `?reject=<slipId>` the reject sheet, and
// `?confirmed=<slipId>` / `?rejected=<slipId>` show the toast once after deciding. The bot links here (SUC-17).
// After a confirm, `&payment=<paymentId>` offers the celebration card to share when the bot couldn't push it (SUC-45).
// Advances: `?rejectAdvance=<id>` opens the reason sheet; `?approvedAdvance=<id>` / `?rejectedAdvance=<id>` the toast.
export default async function ApprovalsPage({ params, searchParams }: PageProps<"/trips/[tripId]/approvals">) {
  const locale = await getLocale();
  const { tripId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const path = `${tripPath}/approvals`;
  await requireActor(path);
  const ctx = await getDataContext();
  const [queue, pending] = await Promise.all([listSlipsToReviewFor(ctx, tripId), listPendingAdvancesFor(ctx, tripId)]);
  if (!queue && !pending) redirect(tripPath);

  const t = getRequestStrings().approvals;
  const today = bangkokToday();
  const slips = queue?.slips ?? [];
  // Nothing is decided while a new Money holder is asked (as Slips). Never the viewer's own Advance.
  const canDecide = !queue?.isHolderChanging;
  const advances = (pending ?? []).filter((a) => a.canDecide);
  const pick = (key: string) => {
    const slipId = query[key];
    return canDecide && typeof slipId === "string" ? slips.find((s) => s.slipId === slipId) : undefined;
  };
  const confirming = pick("confirm");
  const rejecting = pick("reject");
  const rejectingAdvance = canDecide ? advances.find((a) => a.expenseId === query.rejectAdvance) : undefined;
  const href = (key: string, id: string) => `${path}?${key}=${encodeURIComponent(id)}`;
  const [toast, celebration, decider] = await Promise.all([
    decisionToast(ctx, tripId, query),
    typeof query.confirmed === "string" ? loadCelebrationShare(ctx, tripId, query.payment) : null,
    // The reject sheet previews the reason under the viewer's own name.
    rejectingAdvance ? getAdvanceFor(ctx, tripId, rejectingAdvance.expenseId).then((v) => v?.viewer.displayName ?? "") : "",
  ]);
  const byId = new Map(advances.map((a) => [a.expenseId, a]));

  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={t.title} backHref={tripPath} />
      {queue?.isHolderChanging ? <Banner variant="info" title={t.holderChangingTitle} body={t.holderChangingBody} className="mt-2 mb-4" /> : null}
      {celebration ? <CelebrationShare share={celebration} /> : null}
      {slips.length === 0 && advances.length === 0 ? (
        <ResultState
          icon={Check}
          glyph="solid"
          className="flex-1"
          title={t.clearTitle}
          body={t.clearBody}
          action={
            <Link href={tripPath} className={buttonVariants({ variant: "secondary", block: true })}>
              {t.backToTrip}
            </Link>
          }
        />
      ) : null}
      {slips.length > 0 ? (
        <Section title={format(t.slips, { count: slips.length })}>
          {slips.map((slip) => (
            <SlipCard
              key={slip.slipId}
              slip={slip}
              today={today}
              canDecide={canDecide}
              confirmHref={href("confirm", slip.slipId)}
              rejectHref={href("reject", slip.slipId)}
            />
          ))}
        </Section>
      ) : null}
      <AdvanceQueue
        tripId={tripId}
        advances={advances.map(advanceToReview)}
        today={today}
        canDecide={canDecide}
        hrefFor={(id) => advanceHref(tripId, id, "approvals")}
        approveActionFor={(id) => approveAdvanceAction.bind(null, tripId, id, byId.get(id)!.version, "queue")}
        rejectHrefFor={(id) => href("rejectAdvance", id)}
        receiptFor={(id) => {
          const a = byId.get(id)!;
          return a.receipt ? (
            <ReceiptThumb src={a.receipt.imageSrc} alt={format(getRequestStrings().receipts.viewer.alt, { title: a.title })} size="sm" />
          ) : undefined;
        }}
      />
      {confirming && !slipBlocker(confirming) ? (
        <ConfirmSlipSheet
          key={confirming.slipId}
          slip={confirming}
          sentTime={formatTime(confirming.sentAt, today, locale)}
          action={confirmSlipAction.bind(null, tripId, confirming.slipId)}
          closeHref={path}
          openerId={slipOpenerId.confirm(confirming.slipId)}
        />
      ) : rejecting && queue ? (
        <RejectSlipSheet
          key={rejecting.slipId}
          slip={rejecting}
          holderName={queue.holderName}
          sentTime={formatTime(rejecting.sentAt, today, locale)}
          action={rejectSlipAction.bind(null, tripId, rejecting.slipId)}
          closeHref={path}
          openerId={slipOpenerId.reject(rejecting.slipId)}
        />
      ) : rejectingAdvance ? (
        <RejectAdvanceSheet
          key={rejectingAdvance.expenseId}
          tripId={tripId}
          advance={{
            advanceId: rejectingAdvance.expenseId,
            title: rejectingAdvance.title,
            satang: rejectingAdvance.satang,
            paidBy: rejectingAdvance.paidBy,
            category: rejectingAdvance.category,
          }}
          deciderName={decider}
          action={rejectAdvanceAction.bind(null, tripId, rejectingAdvance.expenseId, rejectingAdvance.version, "queue")}
          closeHref={path}
          openerId={advanceOpenerId.reject(rejectingAdvance.expenseId)}
        />
      ) : null}
      {toast ? <SavedToast message={toast} clearHref={path} /> : null}
    </main>
  );
}

/** A waiting Advance as its S14 card shows it. */
function advanceToReview(a: PendingAdvance): AdvanceToReview {
  return {
    advanceId: a.expenseId,
    title: a.title,
    satang: a.satang,
    categoryName: a.category.name,
    paidBy: a.paidBy,
    recordedAt: a.recordedAt,
    splitText: a.shares.length > 0 ? splitLine(a.shares, getRequestStrings().expenses) : "",
    hasReceipt: a.receipt !== null,
    receiptWaived: a.receiptWaived,
  };
}

/**
 * The one-time toast after a decision. The query only names the Slip or Advance: what it says comes
 * from the records, and only when it really was confirmed, approved or rejected.
 */
async function decisionToast(ctx: Awaited<ReturnType<typeof getDataContext>>, tripId: string, query: Record<string, string | string[] | undefined>): Promise<string | null> {
  const { confirmed, rejected, approvedAdvance, rejectedAdvance } = query;
  const advanceId = typeof approvedAdvance === "string" ? approvedAdvance : typeof rejectedAdvance === "string" ? rejectedAdvance : null;
  if (advanceId) {
    const view = await getAdvanceFor(ctx, tripId, advanceId);
    const a = getRequestStrings().advances.toast;
    if (!view) return null;
    const name = view.advance.paidBy.displayName;
    if (typeof approvedAdvance === "string" && view.advance.status === "approved") return format(a.approved, { name, amount: formatBaht(view.advance.satang) });
    if (typeof rejectedAdvance === "string" && view.advance.status === "rejected") return format(a.rejected, { name });
    return null;
  }
  const status = typeof confirmed === "string" ? "confirmed" : typeof rejected === "string" ? "rejected" : null;
  const slipId = status === "confirmed" ? confirmed : rejected;
  if (!status || typeof slipId !== "string") return null;
  const decision = await getSlipDecisionFor(ctx, tripId, slipId);
  return decision?.status === status ? decisionToastText(decision, getRequestStrings().approvals) : null;
}
