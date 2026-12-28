import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Banner } from "@/components/tp/banner";
import { buttonVariants } from "@/components/tp/button-variants";
import { TopBar } from "@/components/tp/top-bar";
import { collectionName } from "@/domain/collection-name";
import { formatBaht } from "@/domain/money";
import { collectionStartedCard } from "@/domain/share-cards";
import { bangkokToday } from "@/domain/trip-phase";
import { appUrl } from "@/server/app-url";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getCollectionFor } from "@/server/data/collections";
import { listConfirmedSlipsFor } from "@/server/data/confirmed-slips";
import { getAccountChangedNotice, getReceivingAccountStatusFor } from "@/server/data/pool-wallets";
import { acceptsSlips } from "@/server/data/settlement";
import { getTripFor } from "@/server/data/trips";
import { format } from "@/strings";
import { leftPayNote } from "../../../_components/left-pill";
import { themeKey } from "../../../_components/look-draft";
import { AccountChangedNotice } from "../../../_components/receiving-account";
import { ReceivingAccountStatus } from "../../../_components/receiving-account-status";
import { CelebrationShare } from "../../_components/celebration-share";
import { loadCelebrationShare } from "../../_components/load-celebration-share";
import { ShareToGroupButton } from "../../_components/share-to-group-button";
import { deleteCollectionAction, lowerCollectionAmountAction, recordPaymentAction, stopMonthlyPlanAction, updateCollectionAction } from "../actions";
import { CollectionDetail, openerId } from "./_components/collection-detail";
import { PayBar } from "./_components/pay-bar";
import { collectionShareText } from "./_components/share-text";
import { getLocale, getRequestStrings } from "@/server/locale";
import { DeleteCollectionSheet, EditCollectionSheet, LowerCollectionSheet, RecordPaymentSheet, PreloadSheets, StopPlanSheet } from "./_components/collection-sheets";

/** Whole days from one "YYYY-MM-DD" to a later one (both Bangkok calendar days). */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// S08 Collection detail: every Member of the Trip sees who has paid; anyone else gets "not found".
// `?created=1` is the first view after S07 (share prompt). For the Trip creator or Money holder:
// `?member=<id>` opens the record sheet, `?edit=1` the edit sheet, `?delete=1` the delete sheet (only
// while nothing is paid), `?lower=1` the lower-amount sheet (the Trip creator, before the Settlement,
// SUC-106), `?lowered=all|<id>` its one-time toast, and `?recorded=<id>` shows the "saved" toast once after recording, with
// `&payment=<id>` offering the celebration card to share when the bot couldn't push it (SUC-45).
export default async function CollectionPage({ params, searchParams }: PageProps<"/trips/[tripId]/collections/[collectionId]">) {
  await getLocale();
  const { tripId, collectionId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const path = `${tripPath}/collections/${encodeURIComponent(collectionId)}`;
  await requireActor(path);
  const today = bangkokToday();
  const ctx = await getDataContext();
  const [view, trip, slips] = await Promise.all([
    getCollectionFor(ctx, tripId, collectionId, today),
    getTripFor(ctx, tripId),
    // SUC-117: only the Slips this viewer may open.
    listConfirmedSlipsFor(ctx, tripId),
  ]);
  if (!view || !trip) notFound();

  const strings = getRequestStrings();
  const t = strings.collections;
  const name = collectionName(view.name, view.number, strings);
  // While a new Money holder is asked, or once the Settlement has started (SUC-56 M5), nothing can be
  // recorded (the server refuses too).
  const isSettling = view.canManage && !(await acceptsSlips(ctx.db, tripId));
  const canRecord = view.canManage && !view.isHolderChangePending && !isSettling;
  const me = view.members.find((m) => m.isViewer);
  const recording =
    canRecord && typeof query.member === "string"
      ? view.members.find((m) => m.memberId === query.member && m.status !== "exempt")
      : undefined;

  const recorded = view.canManage && typeof query.recorded === "string" ? view.members.find((m) => m.memberId === query.recorded) : undefined;
  const celebration = recorded ? await loadCelebrationShare(ctx, tripId, query.payment) : null;
  // SUC-106 (ADR 0011): only the Trip creator (an active Member, on an open Trip: canManage) lowers, and only
  // before the Settlement. The page already knows all of it; the server checks again on every call.
  const canLower = trip.isCreator && view.canManage && Boolean(me) && !me?.isLeft && !isSettling;
  const lowered = canLower && typeof query.lowered === "string" ? query.lowered : undefined;
  const loweredMember = lowered && lowered !== "all" ? view.members.find((m) => m.memberId === lowered) : undefined;
  const loweredToast =
    lowered === "all"
      ? format(t.lower.done.all, { new: formatBaht(view.amountSatang) })
      : loweredMember
        ? format(loweredMember.owedSatang === 0 ? t.lower.done.zero : t.lower.done.one, {
            name: loweredMember.displayName,
            new: formatBaht(loweredMember.owedSatang),
          })
        : undefined;
  const isLowering = canLower && query.lower === "1";
  const isEditing = view.canManage && query.edit === "1";
  const isDeleting = view.canManage && view.canDelete && query.delete === "1";
  // SUC-109 (ADR 0012): only the Trip creator stops a monthly plan, while it has months still to come.
  const canStopPlan = trip.isCreator && view.canManage && Boolean(me) && !me?.isLeft && (view.plan?.futureMonths ?? 0) > 0;
  const isStoppingPlan = canStopPlan && query.stopPlan === "1";

  let shareSlot;
  if (view.canManage) {
    const payUrl = appUrl(`${path}/pay`);
    // Both take the typed name and how many owe, and apply the group rule themselves (one Member owing: default name).
    const owingCount = view.members.filter((m) => m.owedSatang > 0).length;
    const card = collectionStartedCard({
      tripName: trip.name,
      themeKey: themeKey(trip.look.theme),
      collectionNumber: view.number,
      collectionName: view.name ?? undefined,
      memberCount: owingCount,
      dueDate: view.dueDate,
      payUrl,
    });
    const text = collectionShareText({ name: view.name, number: view.number, owingCount, dueDate: view.dueDate, payUrl });
    shareSlot = (
      <ShareToGroupButton
        messages={[card]}
        fallbackUrl={`https://line.me/R/share?text=${encodeURIComponent(text)}`}
        label={t.share.button}
      />
    );
  }

  // The viewer's one action, pinned to the bottom: pay what is left, or see the Slip that waits. None
  // for a Left member (SUC-26): they send no Slip, and the Money holder records what they pay.
  let payAction;
  const tripEnded = trip.closed || trip.archived;
  if (!me || me.isLeft || tripEnded) {
    payAction = undefined;
  } else if (me.remainingSatang > 0 && me.status !== "waiting") {
    payAction = (
      <Link href={`${path}/pay`} className={buttonVariants({ block: true })}>
        {format(t.detail.pay, { amount: formatBaht(me.remainingSatang) })}
      </Link>
    );
  } else if (me.status === "waiting") {
    payAction = (
      <Link href={`${path}/slip`} className={buttonVariants({ variant: "secondary", block: true })}>
        {t.detail.viewSlip}
      </Link>
    );
  }

  // A Left member who still owes is told, in the same place, to pay the Money holder directly.
  const payNote = me?.isLeft && me.remainingSatang > 0 && me.status !== "waiting" ? leftPayNote(view.holderName ?? "", getRequestStrings().leftMember) : null;
  // A Closed or archived Trip takes no payment (SUC-56): say so where the Pay button would be.
  const owesNothingMore = !me || me.isLeft || me.remainingSatang === 0 || me.status === "waiting";
  const footerNote = tripEnded && !owesNothingMore ? t.detail.tripEndedNoPay : payNote;
  const footer = payAction ?? (footerNote ? <p className="m-0 text-[14px] leading-[1.4] font-medium text-pretty text-ink-muted">{footerNote}</p> : null);

  // SUC-48: someone who still has to pay learns the Money holder changed the account lately (Members
  // only: getCollectionFor checked). Not a Left member: they get no QR to pay to.
  // SUC-62 §4: a new account waiting, or changed in the last 24 hours, for every Member. The 7-day notice
  // already says a change happened to whoever is about to pay, so §4g's banner doesn't repeat it.
  const [accountChanged, accountStatus] = await Promise.all([
    payAction ? getAccountChangedNotice(ctx.db, tripId) : null,
    getReceivingAccountStatusFor(ctx, tripId),
  ]);

  return (
    <main className={footer ? "flex flex-1 flex-col" : "flex flex-1 flex-col pb-8"}>
      <TopBar title={name} backHref={tripPath} />
      {view.canManage && view.isHolderChangePending ? (
        <Banner variant="info" title={t.detail.holderPendingTitle} body={t.detail.holderPendingBody} className="mt-2 mb-4" />
      ) : null}
      {isSettling ? <Banner variant="info" title={t.detail.settlingTitle} body={t.detail.settlingBody} className="mt-2 mb-4" /> : null}
      <ReceivingAccountStatus
        tripId={tripId}
        waiting={accountStatus.waiting}
        recent={accountChanged ? null : accountStatus.recent}
        className="mt-2 mb-4"
      />
      {accountChanged && !accountStatus.waiting ? <AccountChangedNotice {...accountChanged} className="mt-2 mb-4" /> : null}
      {celebration ? <CelebrationShare share={celebration} /> : null}
      <CollectionDetail
        theme={themeKey(trip.look.theme)}
        summary={{
          collectionId: view.id,
          collectionNumber: view.number,
          name,
          dueDate: view.dueDate,
          isOverdue: view.isOverdue,
          overdueDays: view.isOverdue ? daysBetween(view.dueDate, today) : undefined,
          ...view.totals,
        }}
        members={view.members.map((m) => {
          const slipSrcs = slips.filter((s) => s.collectionId === view.id && s.memberId === m.memberId).map((s) => s.imageSrc);
          return slipSrcs.length > 0 ? { ...m, slipSrcs } : m;
        })}
        canRecord={canRecord}
        justCreated={query.created === "1"}
        shareSlot={shareSlot}
        recordHref={(memberId) => `${path}?member=${encodeURIComponent(memberId)}`}
        manage={
          view.canManage
            ? {
                editHref: `${path}?edit=1`,
                lowerHref: canLower ? `${path}?lower=1` : undefined,
                deleteHref: view.canDelete ? `${path}?delete=1` : undefined,
                stopPlan: canStopPlan ? { href: `${path}?stopPlan=1`, futureMonths: view.plan!.futureMonths } : undefined,
              }
            : undefined
        }
        loweredToast={loweredToast}
        recordedToast={
          recorded?.latestPaidSatang !== undefined
            ? { displayName: recorded.displayName, amountSatang: recorded.latestPaidSatang, remainingSatang: recorded.remainingSatang }
            : undefined
        }
        hasPayBar={Boolean(footer)}
      />
      {footer ? <PayBar>{footer}</PayBar> : null}
      <PreloadSheets />
      {recording ? (
        <RecordPaymentSheet
          key={recording.memberId}
          member={{ memberId: recording.memberId, displayName: recording.displayName }}
          owedSatang={recording.remainingSatang}
          today={today}
          action={recordPaymentAction.bind(null, tripId, collectionId)}
          closeHref={path}
          openerId={openerId.record(recording.memberId)}
          holderName={view.holderName ?? undefined}
          requestKey={randomUUID()}
        />
      ) : null}
      {isEditing ? (
        <EditCollectionSheet
          collection={{ collectionId: view.id, collectionNumber: view.number, name: view.name, dueDate: view.dueDate }}
          today={today}
          action={updateCollectionAction.bind(null, tripId, collectionId)}
          closeHref={path}
          openerId={openerId.edit}
          amountsLock={isSettling ? "settling" : canLower ? "creator" : "holder"}
        />
      ) : null}
      {isLowering ? (
        <LowerCollectionSheet
          collection={{ name, amountSatang: view.amountSatang }}
          members={view.members.map((m) => ({
            memberId: m.memberId,
            displayName: m.displayName,
            owedSatang: m.owedSatang,
            paidSatang: m.paidSatang,
            isLeft: m.isLeft,
          }))}
          action={lowerCollectionAmountAction.bind(null, tripId, collectionId)}
          closeHref={path}
          openerId={openerId.lower}
        />
      ) : null}
      {isDeleting ? (
        <DeleteCollectionSheet
          collection={{ collectionId: view.id, collectionNumber: view.number, name: view.name }}
          action={deleteCollectionAction.bind(null, tripId, collectionId)}
          closeHref={path}
          openerId={openerId.delete}
        />
      ) : null}
      {isStoppingPlan ? (
        <StopPlanSheet
          futureMonths={view.plan!.futureMonths}
          action={stopMonthlyPlanAction.bind(null, tripId, collectionId)}
          closeHref={path}
          openerId={openerId.stopPlan}
        />
      ) : null}
    </main>
  );
}
