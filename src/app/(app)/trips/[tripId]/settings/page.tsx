import { notFound } from "next/navigation";
import { List, ListRow } from "@/components/tp/list-row";
import { Section } from "@/components/tp/section";
import { TopBar } from "@/components/tp/top-bar";
import { formatDateRange, formatDayTime } from "@/domain/dates";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getReceivingAccountStatusFor, getTripAccountFor } from "@/server/data/pool-wallets";
import { getDeleteTripFactsFor } from "@/server/data/trip-lifecycle";
import { getTripMoneyFor } from "@/server/data/trip-money";
import { getTripFor } from "@/server/data/trips";
import { ReceivingAccountRow } from "../../_components/receiving-account";
import { ReceivingAccountStatus } from "../../_components/receiving-account-status";
import { format } from "@/strings";
import { accountChangedToast } from "../promptpay/account-changed-toast";
import { SavedToast } from "../collections/[collectionId]/_components/saved-toast";
import { LookEditor } from "./_components/look-editor";
import { lifecycleOpenerIds, TripLifecycleSection } from "./_components/trip-lifecycle-section";
import { archiveTripAction, deleteTripAction, setMoneyModeAction, setTripBudgetAction, unarchiveTripAction } from "./actions";
import { getLocale, getRequestStrings } from "@/server/locale";
import { BUDGET_ID, MONEY_MODE_ID, MoneySection } from "./_components/money-section";
import { ArchiveTripSheet, BudgetSheet, DeleteTripSheet, MoneyModeSheet, PreloadSheets } from "./_components/settings-sheets";

/** The rows that open the two money sheets: focus comes back to them. */

// S17 Trip settings: the Trip creator only. Anyone else gets "not found", the same as a Trip they can't
// see. The look only while the Trip accepts changes; the LINE group link (SUC-16) on a Closed Trip too,
// so it can let the group go (SUC-28), never on an archived one; archive, bring back and delete
// (SUC-46) in every phase, Closed or archived too. First, in every state: the Trip's name, destination
// and dates, which open the edit screen (SUC-79). That screen says why a Closed or archived Trip can't change.
export default async function TripSettingsPage({ params, searchParams }: PageProps<"/trips/[tripId]/settings">) {
  const locale = await getLocale();
  const { tripId } = await params;
  const query = await searchParams;
  await requireActor(`/trips/${encodeURIComponent(tripId)}/settings`);
  const ctx = await getDataContext();
  // The receiving account row only for a creator who also holds the money, while the Trip accepts changes (SUC-48).
  // SUC-62 §4: the Trip creator can cancel a new account that waits, so they see it here too.
  const [trip, account, accountStatus] = await Promise.all([
    getTripFor(ctx, tripId),
    getTripAccountFor(ctx, tripId),
    getReceivingAccountStatusFor(ctx, tripId),
  ]);
  if (!trip || !trip.isCreator) notFound();

  const strings = getRequestStrings();
  const here = `/trips/${trip.id}/settings`;
  const sheetHref = (sheet: "archive" | "delete") => `${here}?${sheet}=1`;
  const editable = !trip.closed && !trip.archived;
  const { waiting } = accountStatus;
  const accountSub = waiting
    ? format(strings.receivingAccount.pending.settingsSub, { oldLast4: waiting.oldLast4, last4: waiting.last4, when: formatDayTime(waiting.effectiveAt, locale) })
    : undefined;
  // SUC-113: how the Trip handles money, and its budget. A pool Trip has the row only until its pool is
  // used: after that there is nothing left to change.
  const money = await getTripMoneyFor(ctx, tripId);
  const showsMoney = editable && money !== null && (money.moneyMode !== null || (money.canChangeMode && !money.isPoolUsed));
  const np = strings.noPool;
  const sheet = query.archive === "1" && !trip.archived ? "archive" : query.delete === "1" ? "delete" : null;
  const facts = sheet === "delete" ? await getDeleteTripFactsFor(ctx, trip.id) : null;
  const moneySheet = !showsMoney || sheet ? null : query.money === "1" && money.canChangeMode ? "mode" : query.budget === "1" && money.canChangeBudget ? "budget" : null;
  const toast =
    query.moneySaved === "1"
      ? np.settings.saved
      : query.budgetSaved === "1"
        ? strings.tripMoney.budget.saved
        : query.detailsSaved === "1"
      ? strings.trip.details.saved
      : query.archived === "1"
        ? strings.tripLifecycle.toast.archived
        : query.unarchived === "1"
          ? strings.tripLifecycle.toast.unarchived
          : await accountChangedToast(ctx, trip.id, query.accountChanged, strings, locale);

  return (
    <main className="flex flex-1 flex-col">
      <TopBar title={strings.trip.settings.title} backHref={`/trips/${trip.id}`} />
      <ReceivingAccountStatus tripId={trip.id} waiting={waiting} recent={accountStatus.recent} className="mt-2 mb-4" />
      <Section title={strings.trip.details.section}>
        <List>
          <ListRow
            href={`/trips/${trip.id}/details`}
            title={trip.name}
            sub={format(strings.trip.details.rowSub, { destination: trip.destination, dates: formatDateRange(trip.startDate, trip.endDate, locale) })}
            chevron
          />
        </List>
        <p className="mt-2 mb-0 text-small text-ink-muted">{strings.trip.details.creatorOnly}</p>
      </Section>
      {editable ? (
        <>
          <LookEditor
            tripId={trip.id}
            look={trip.look}
            destination={trip.destination}
            preview={{ name: trip.name, meta: formatDateRange(trip.startDate, trip.endDate, locale) }}
          />
          {showsMoney ? (
            <MoneySection
              mode={money.moneyMode ?? "pool"}
              budget={money.budget}
              modeHref={money.canChangeMode ? `${here}?money=1` : undefined}
              budgetHref={money.canChangeBudget ? `${here}?budget=1` : undefined}
            />
          ) : null}
          {/* SUC-86: the Money holder's section. One way in, to "เปลี่ยนบัญชีทริป" (or the first "บัญชีทริป"): a Trip account is only ever replaced. */}
          {account ? (
            <Section title={strings.moneyHolder.title} className="mb-6">
              <ReceivingAccountRow method={account.method} href={`/trips/${trip.id}/promptpay?from=settings`} sub={accountSub} />
              <p className="m-0 mt-2 max-w-[36ch] text-small text-pretty text-ink-muted">{strings.moneyHolder.note}</p>
            </Section>
          ) : null}
        </>
      ) : null}
      {trip.archived ? null : (
        <Section title={strings.lineGroup.row}>
          <List>
            <ListRow href={`/trips/${trip.id}/line-group`} title={strings.lineGroup.title} chevron />
          </List>
        </Section>
      )}
      <TripLifecycleSection
        tripId={trip.id}
        archived={trip.archived}
        archiveHref={sheetHref("archive")}
        deleteHref={sheetHref("delete")}
        unarchiveAction={unarchiveTripAction.bind(null, trip.id)}
      />
      <PreloadSheets />
      {sheet === "archive" ? (
        <ArchiveTripSheet tripId={trip.id} action={archiveTripAction.bind(null, trip.id)} closeHref={here} openerId={lifecycleOpenerIds.archive} />
      ) : null}
      {sheet === "delete" && facts ? (
        <DeleteTripSheet
          tripId={trip.id}
          tripName={trip.name}
          {...facts}
          // Archive first when money is recorded; an archived Trip has nothing to offer instead.
          hasMoney={facts.hasMoney && !trip.archived}
          archiveHref={sheetHref("archive")}
          action={deleteTripAction.bind(null, trip.id)}
          closeHref={here}
          openerId={lifecycleOpenerIds.delete}
        />
      ) : null}
      {moneySheet === "mode" && money ? (
        <MoneyModeSheet current={money.moneyMode ?? "pool"} action={setMoneyModeAction.bind(null, trip.id)} closeHref={here} openerId={MONEY_MODE_ID} />
      ) : null}
      {moneySheet === "budget" && money ? (
        <BudgetSheet
          budget={money.budget}
          members={money.members.map(({ member, satang }) => ({ memberId: member.memberId, displayName: member.displayName, satang }))}
          action={setTripBudgetAction.bind(null, trip.id)}
          closeHref={here}
          openerId={BUDGET_ID}
        />
      ) : null}
      {toast ? <SavedToast message={toast} clearHref={here} /> : null}
    </main>
  );
}
