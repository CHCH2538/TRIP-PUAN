import { notFound } from "next/navigation";
import { List, ListRow, Section, TopBar } from "@/components/tp";
import { formatDateRange } from "@/domain/dates";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getReceivingAccountFor } from "@/server/data/pool-wallets";
import { getDeleteTripFactsFor } from "@/server/data/trip-lifecycle";
import { getTripFor } from "@/server/data/trips";
import { ReceivingAccountRow } from "../../_components/receiving-account";
import { accountChangedToast } from "../promptpay/account-changed-toast";
import { SavedToast } from "../collections/[collectionId]/_components/saved-toast";
import { ArchiveTripSheet } from "./_components/archive-trip-sheet";
import { DeleteTripSheet } from "./_components/delete-trip-sheet";
import { LookEditor } from "./_components/look-editor";
import { lifecycleOpenerIds, TripLifecycleSection } from "./_components/trip-lifecycle-section";
import { archiveTripAction, deleteTripAction, unarchiveTripAction } from "./actions";
import { getLocale, getRequestStrings } from "@/server/locale";

// S17 Trip settings: the Trip creator only. Anyone else gets "not found", the same as a Trip they can't
// see. The look only while the Trip accepts changes; the LINE group link (SUC-16) on a Closed Trip too,
// so it can let the group go (SUC-28), never on an archived one; archive, bring back and delete
// (SUC-46) in every phase, Closed or archived too.
export default async function TripSettingsPage({ params, searchParams }: PageProps<"/trips/[tripId]/settings">) {
  const locale = await getLocale();
  const { tripId } = await params;
  const query = await searchParams;
  await requireActor(`/trips/${encodeURIComponent(tripId)}/settings`);
  const ctx = await getDataContext();
  // The receiving account row only for a creator who also holds the money, while the Trip accepts changes (SUC-48).
  const [trip, account] = await Promise.all([getTripFor(ctx, tripId), getReceivingAccountFor(ctx, tripId)]);
  if (!trip || !trip.isCreator) notFound();

  const strings = getRequestStrings();
  const here = `/trips/${trip.id}/settings`;
  const sheetHref = (sheet: "archive" | "delete") => `${here}?${sheet}=1`;
  const editable = !trip.closed && !trip.archived;
  const sheet = query.archive === "1" && !trip.archived ? "archive" : query.delete === "1" ? "delete" : null;
  const facts = sheet === "delete" ? await getDeleteTripFactsFor(ctx, trip.id) : null;
  const toast =
    query.archived === "1"
      ? strings.tripLifecycle.toast.archived
      : query.unarchived === "1"
        ? strings.tripLifecycle.toast.unarchived
        : await accountChangedToast(ctx, trip.id, query.accountChanged, strings, locale);

  return (
    <main className="flex flex-1 flex-col">
      <TopBar title={strings.trip.settings.title} backHref={`/trips/${trip.id}`} />
      {editable ? (
        <>
          <LookEditor
            tripId={trip.id}
            look={trip.look}
            destination={trip.destination}
            preview={{ name: trip.name, meta: formatDateRange(trip.startDate, trip.endDate, locale) }}
          />
          {account ? (
            <div className="mb-6">
              <ReceivingAccountRow kind={account.kind} masked={account.masked} href={`/trips/${trip.id}/promptpay?from=settings`} />
            </div>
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
      {toast ? <SavedToast message={toast} clearHref={here} /> : null}
    </main>
  );
}
