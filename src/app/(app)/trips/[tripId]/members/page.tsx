import Link from "next/link";
import { notFound } from "next/navigation";
import { Link as LinkIcon, Lock, UserRoundPlus } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { buttonVariants } from "@/components/tp/button-variants";
import { Icon } from "@/components/tp/icon";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { Section } from "@/components/tp/section";
import { TopBar } from "@/components/tp/top-bar";
import { freshSignInHref } from "@/server/auth/fresh-sign-in";
import { freshSignInRetryFor } from "@/server/auth/fresh-sign-in-retry";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getMyPersonalAccountFor } from "@/server/data/account-promptpay";
import { listBalancesFor } from "@/server/data/balance";
import { listMembersFor } from "@/server/data/members";
import { getHolderRequestCancelledFor, getMoneyHolderRequestFor, getTripAccountFor } from "@/server/data/pool-wallets";
import { format } from "@/strings";
import { toastOf } from "../../../account/promptpay/hrefs";
import { MyPromptPayRow } from "../../_components/my-promptpay-row";
import { ReceivingAccountRow } from "../../_components/receiving-account";
import { accountRowText } from "../../_components/receiving-method-text";
import { accountChangedToast } from "../promptpay/account-changed-toast";
import { SavedToast } from "../collections/[collectionId]/_components/saved-toast";
import { bringBackMemberAction, markMemberLeftAction } from "./actions";
import { TripTabs } from "../_components/trip-tabs";
import { AddMemberSheet } from "./_components/add-member-sheet";
import { BalanceSummary, type BalanceSummaryRow } from "./_components/balance-summary";
import { HolderRequest } from "./_components/holder-request";
import { MemberSheet, type SheetStep } from "./_components/member-sheet";
import { PendingClaims } from "./_components/pending-claims";
import { getLocale, getRequestStrings } from "@/server/locale";

// S16 Members. Everyone sees every Member's Balance and opens its breakdown; the Trip creator also adds
// name-only Members, manages the invite link, approves waiting claims, and opens each Member's sheet
// (?member=<id>, with &step=remove, &step=holder or &step=leave). A Member the Trip creator asked to be Money holder
// answers here. The current Money holder opens the Trip account from here (SUC-48). SUC-86 (designer 12326):
// the Trip account's row sits at the top under "เงินกองกลาง" and the viewer's Personal account's at the
// bottom under "ของฉัน", with different lead marks, so the two are never taken for each other.
export default async function MembersPage({ params, searchParams }: PageProps<"/trips/[tripId]/members">) {
  const locale = await getLocale();
  const { tripId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const base = `${tripPath}/members`;
  await requireActor(base);
  const ctx = await getDataContext();
  const [page, balances, holderRequest, cancelledRequest, account, myAccount] = await Promise.all([
    listMembersFor(ctx, tripId),
    listBalancesFor(ctx, tripId),
    getMoneyHolderRequestFor(ctx, tripId),
    // SUC-86: the request was cancelled by the lock; shown in place of the accept prompt.
    getHolderRequestCancelledFor(ctx, tripId),
    // The current Money holder's way in to the Trip account (SUC-48, SUC-86). Null for anyone else.
    getTripAccountFor(ctx, tripId),
    // The viewer's own Personal account, masked: only ever their own.
    getMyPersonalAccountFor(ctx),
  ]);
  if (!page || !balances) notFound();

  const t = getRequestStrings().members;
  const canManage = page.isViewerCreator && !page.closed;
  const selected = canManage ? page.members.find((m) => m.id === query.member) : undefined;
  const step: SheetStep = query.step === "remove" || query.step === "holder" || query.step === "leave" ? query.step : "actions";
  const holder = page.members.find((m) => m.isMoneyHolder);
  const me = page.members.find((m) => m.isMe);
  // SUC-104: what waits on the viewer: the claims (the Trip creator's) and a Money holder request, from reads this page makes already.
  // Nothing on a Closed or archived Trip, nor for a Left member.
  const tabBadge = page.closed || me?.isLeft ? 0 : page.pendingClaims.length + (holderRequest ? 1 : 0);
  // SUC-86: the Trip creator who still holds the role and has no Trip account yet chooses who holds the money.
  const noAccountYet = canManage && account !== null && account.method === null;
  const canPickHolder = noAccountYet && !page.isMoneyHolderLocked;
  const promptPayToast = toastOf(query.promptPay);
  const accountToast = await accountChangedToast(ctx, tripId, query.accountChanged, getRequestStrings(), locale);
  const rows = page.members.map(
    (member): BalanceSummaryRow => ({
      memberId: member.id,
      displayName: member.name,
      isViewer: member.isMe,
      isCreator: member.isCreator,
      isMoneyHolder: member.isMoneyHolder,
      isPendingMoneyHolder: member.isPendingMoneyHolder,
      isNameOnly: member.isNameOnly,
      isLeft: member.isLeft,
      ...(balances.balances.get(member.id) ?? { balanceSatang: null, hasShares: false }),
      href: `${tripPath}/balance/${encodeURIComponent(member.id)}?from=members`,
    }),
  );

  return (
    <main className="flex flex-1 flex-col pb-28">
      <TopBar title={format(t.list.title, { count: page.members.length })} backHref={tripPath} />
      <HolderRequest
        tripId={tripId}
        request={holderRequest}
        personalAccount={holderRequest && myAccount?.method ? accountRowText(myAccount.method, getRequestStrings()) : undefined}
        reauthHref={freshSignInHref(base)}
        notProven={holderRequest ? await freshSignInRetryFor(base) : undefined}
      />
      {cancelledRequest && !holderRequest ? (
        <div className="mb-space-4">
          <Banner variant="info" title={t.request.cancelled.title} body={format(t.request.cancelled.body, { holder: cancelledRequest.holder })} />
          <Link href={tripPath} className={buttonVariants({ variant: "secondary", block: true, className: "mt-3" })}>
            {t.request.cancelled.close}
          </Link>
        </div>
      ) : null}
      {account ? (
        <Section title={t.list.poolSection} className="mt-space-4 mb-space-4">
          <ReceivingAccountRow method={account.method} href={`${tripPath}/promptpay`} />
          {canPickHolder ? (
            <List>
              <ListRow href={`${base}/holder`} lead={<RowIcon icon={UserRoundPlus} direction="in" />} title={t.pick.open} chevron />
            </List>
          ) : noAccountYet ? (
            <List>
              <ListRow lead={<RowIcon icon={Lock} />} title={t.sheet.holderLockedReason} />
            </List>
          ) : null}
        </Section>
      ) : null}
      {canManage ? <PendingClaims tripId={tripId} claims={page.pendingClaims} /> : null}
      {canManage ? (
        <div className="mb-space-4 grid grid-cols-2 gap-3">
          <AddMemberSheet tripId={tripId} isNoPool={page.isNoPool} />
          <Link href={`${tripPath}/invite`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Icon icon={LinkIcon} />
            <span>{t.list.inviteLink}</span>
          </Link>
        </div>
      ) : null}
      <BalanceSummary
        rows={rows}
        poolSatang={balances.poolSatang}
        shortfallSatang={balances.shortfallSatang}
        isNoPool={page.isNoPool}
        rowAction={canManage ? (memberId) => `${base}?member=${encodeURIComponent(memberId)}` : undefined}
      />
      <Section title={t.list.mineSection}>
        <MyPromptPayRow current={myAccount?.method ?? null} name={me?.name} href={`/account/promptpay?from=${encodeURIComponent(tripId)}`} />
      </Section>
      {canManage ? (
        <MemberSheet
          tripId={tripId}
          basePath={base}
          member={selected ?? null}
          step={step}
          holderName={holder?.name ?? null}
          isMoneyHolderLocked={page.isMoneyHolderLocked}
          isNoPool={page.isNoPool}
          markLeftAction={markMemberLeftAction}
          bringBackAction={bringBackMemberAction}
        />
      ) : null}
      {accountToast ? <SavedToast message={accountToast} clearHref={base} aboveTabBar /> : null}
      {promptPayToast ? <SavedToast message={getRequestStrings().myPromptPay.toast[promptPayToast]} clearHref={base} aboveTabBar /> : null}
      <TripTabs tripId={tripId} phase={page.phase} current="members" badges={{ members: tabBadge }} isNoPool={page.isNoPool} />
    </main>
  );
}
