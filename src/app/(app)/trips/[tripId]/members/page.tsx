import Link from "next/link";
import { notFound } from "next/navigation";
import { Link as LinkIcon } from "lucide-react";
import { buttonVariants, Icon, TopBar } from "@/components/tp";
import { freshSignInHref } from "@/server/auth/fresh-sign-in";
import { freshSignInRetryFor } from "@/server/auth/fresh-sign-in-retry";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getMyPersonalAccountFor } from "@/server/data/account-promptpay";
import { listBalancesFor } from "@/server/data/balance";
import { listMembersFor } from "@/server/data/members";
import { getMoneyHolderRequestFor, getReceivingAccountFor } from "@/server/data/pool-wallets";
import { format } from "@/strings";
import { toastOf } from "../../../account/promptpay/hrefs";
import { MyPromptPayRow } from "../../_components/my-promptpay";
import { ReceivingAccountRow } from "../../_components/receiving-account";
import { accountChangedToast } from "../promptpay/account-changed-toast";
import { SavedToast } from "../collections/[collectionId]/_components/saved-toast";
import { bringBackMemberAction, markMemberLeftAction } from "./actions";
import { AddMemberSheet } from "./_components/add-member-sheet";
import { BalanceSummary, type BalanceSummaryRow } from "./_components/balance-summary";
import { HolderRequest } from "./_components/holder-request";
import { MemberSheet, type SheetStep } from "./_components/member-sheet";
import { PendingClaims } from "./_components/pending-claims";
import { getLocale, getRequestStrings } from "@/server/locale";

// S16 Members. Everyone sees every Member's Balance and opens its breakdown; the Trip creator also adds
// name-only Members, manages the invite link, approves waiting claims, and opens each Member's sheet
// (?member=<id>, with &step=remove, &step=holder or &step=leave). A Member the Trip creator asked to be Money holder
// answers here. The current Money holder changes the receiving account from here (SUC-48).
export default async function MembersPage({ params, searchParams }: PageProps<"/trips/[tripId]/members">) {
  const locale = await getLocale();
  const { tripId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const base = `${tripPath}/members`;
  await requireActor(base);
  const ctx = await getDataContext();
  const [page, balances, holderRequest, account, myAccount] = await Promise.all([
    listMembersFor(ctx, tripId),
    listBalancesFor(ctx, tripId),
    getMoneyHolderRequestFor(ctx, tripId),
    // The current Money holder's way in to change where money goes (SUC-48). Null for anyone else.
    getReceivingAccountFor(ctx, tripId),
    // The viewer's own PromptPay for the Settlement (SUC-38), masked: only ever their own.
    getMyPersonalAccountFor(ctx),
  ]);
  if (!page || !balances) notFound();

  const t = getRequestStrings().members;
  const canManage = page.isViewerCreator && !page.closed;
  const selected = canManage ? page.members.find((m) => m.id === query.member) : undefined;
  const step: SheetStep = query.step === "remove" || query.step === "holder" || query.step === "leave" ? query.step : "actions";
  const holder = page.members.find((m) => m.isMoneyHolder);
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
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={format(t.list.title, { count: page.members.length })} backHref={tripPath} />
      <HolderRequest
        tripId={tripId}
        request={holderRequest}
        reauthHref={freshSignInHref(base)}
        notProven={holderRequest ? await freshSignInRetryFor(base) : undefined}
      />
      {account ? (
        <div className="mb-space-4">
          <ReceivingAccountRow kind={account.kind} masked={account.masked} href={`${tripPath}/promptpay`} />
        </div>
      ) : null}
      {canManage ? <PendingClaims tripId={tripId} claims={page.pendingClaims} /> : null}
      {canManage ? (
        <div className="mb-space-4 grid grid-cols-2 gap-3">
          <AddMemberSheet tripId={tripId} />
          <Link href={`${tripPath}/invite`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Icon icon={LinkIcon} />
            <span>{t.list.inviteLink}</span>
          </Link>
        </div>
      ) : null}
      <MyPromptPayRow current={myAccount?.method ?? null} href={`/account/promptpay?from=${encodeURIComponent(tripId)}`} className="mb-space-4" />
      <BalanceSummary
        rows={rows}
        poolSatang={balances.poolSatang}
        shortfallSatang={balances.shortfallSatang}
        rowAction={canManage ? (memberId) => `${base}?member=${encodeURIComponent(memberId)}` : undefined}
      />
      {canManage ? (
        <MemberSheet
          tripId={tripId}
          basePath={base}
          member={selected ?? null}
          step={step}
          holderName={holder?.name ?? null}
          isMoneyHolderLocked={page.isMoneyHolderLocked}
          markLeftAction={markMemberLeftAction}
          bringBackAction={bringBackMemberAction}
        />
      ) : null}
      {accountToast ? <SavedToast message={accountToast} clearHref={base} /> : null}
      {promptPayToast ? <SavedToast message={getRequestStrings().myPromptPay.toast[promptPayToast]} clearHref={base} /> : null}
    </main>
  );
}
