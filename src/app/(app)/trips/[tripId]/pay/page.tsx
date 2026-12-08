import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { List } from "@/components/tp/list-row";
import { ResultState } from "@/components/tp/result-state";
import { Section } from "@/components/tp/section";
import { TopBar } from "@/components/tp/top-bar";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatBaht } from "@/domain/money";
import { bangkokToday } from "@/domain/trip-phase";
import { requireActor } from "@/server/auth/session";
import { getReadContext } from "@/server/data";
import { getSettlementFor, isTryAgain } from "@/server/data/settlement";
import { getSidePaymentChoicesFor } from "@/server/data/side-payment-views";
import { getSlipPageFor, myRejectionsFor } from "@/server/data/slips";
import { getTripHomeFor } from "@/server/data/trip-home";
import { getLocale, getRequestStrings } from "@/server/locale";
import { format } from "@/strings";
import { PayRowList, CollectionPayItem, payRowName } from "../_components/pay-rows";
import { fromPayHref, payItems, payPath } from "../_components/pay-items";
import { uiTransferOf } from "../settlement/view-data";

// SUC-102 B1 "จ่ายให้ใคร": one transfer per person, each with its own QR. The same rows as the Trip home's pay
// box, the first one as the primary, and the later Collections to pay early. Every Member of the Trip sees it
// (anyone else gets "not found", as the Trip home). Nothing here sets an amount: they all come from the
// loaders the Trip home and the pay flows read, and each flow checks again.
export default async function PayScreen({ params }: PageProps<"/trips/[tripId]/pay">) {
  await getLocale();
  const { tripId } = await params;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  await requireActor(payPath(tripId));
  const ctx = await getReadContext();
  const [home, sidePayments, rejections] = await Promise.all([getTripHomeFor(ctx, tripId, bangkokToday()), getSidePaymentChoicesFor(ctx, tripId), myRejectionsFor(ctx, tripId)]);
  if (!home) notFound();

  const strings = getRequestStrings();
  const t = strings.payScreen;
  const phase = home.phaseInfo.phase;
  const top = <TopBar title={t.title} backHref={tripPath} />;

  const settlement = phase === "settling" ? await getSettlementFor(ctx, tripId, { today: bangkokToday() }) : null;
  if (settlement && isTryAgain(settlement)) {
    return (
      <main className="flex flex-1 flex-col pb-8">
        {top}
        <ChangedNotice {...strings.settlement.tryAgain} autoFocus={false} className="mt-3" />
      </main>
    );
  }

  const collectionPath = (collectionId: string) => `${tripPath}/collections/${encodeURIComponent(collectionId)}`;
  const input = {
    tripId,
    phase,
    viewOnly: home.viewer.isLeft,
    // A rejected Slip shows only while the viewer still owes for it (status back to unpaid), as on the Trip home.
    collections: home.collections.map((c) => {
      const rejection = c.viewer.status === "unpaid" || c.viewer.status === "partial" ? rejections.get(c.collectionId) : undefined;
      return {
        ...c,
        viewer: rejection ? { ...c.viewer, rejection: { byName: rejection.byName, reason: rejection.reason } } : c.viewer,
        detailHref: collectionPath(c.collectionId),
        payHref: `${collectionPath(c.collectionId)}/pay`,
        slipHref: `${collectionPath(c.collectionId)}/slip?new=1`,
      };
    }),
    sidePayments,
    transfers: settlement?.started ? settlement.transfers.map((x) => uiTransferOf(tripId, x)) : [],
  };
  let items = payItems(input);
  // While a new Money holder is asked, the Collection pay screen shows no QR: say so here, in the Collection's place.
  const probe = items.rows.find((r) => r.kind === "collection" && !r.waiting) ?? items.later.rows[0];
  if (probe && (await getSlipPageFor(ctx, tripId, probe.id))?.isHolderChanging) items = payItems({ ...input, holderChanging: true });

  if (items.rows.length === 0 && items.later.rows.length === 0 && !items.holderChanging) {
    return (
      <main className="flex flex-1 flex-col pb-8">
        {top}
        <ResultState
          as="h2"
          icon={Check}
          title={t.empty.title}
          body={phase === "settling" ? strings.settlement.section.allDone : t.empty.body}
          action={
            <Link href={tripPath} className={buttonVariants({ block: true })}>
              {t.empty.back}
            </Link>
          }
          className="flex-1"
        />
      </main>
    );
  }

  const holder = home.moneyHolderName;
  const { primary } = items;
  return (
    <main className="flex flex-1 flex-col pb-8">
      {top}
      <p className="m-0 mt-2 text-body text-pretty">{t.body}</p>
      {items.holderChanging ? <Banner variant="info" title={strings.pay.holderChangingTitle} body={strings.pay.holderChangingBody} className="mt-space-4" /> : null}
      {items.rows.length > 0 ? (
        <div className="mt-space-4 border-t-2 border-ink">
          <PayRowList rows={items.rows} moneyHolderName={holder} fromPay viewOnly={items.viewOnly} />
        </div>
      ) : null}
      {primary?.href ? (
        <div className="mt-space-6 grid">
          <Link
            href={fromPayHref(primary.href)}
            className={buttonVariants({ block: true })}
          >
            {primary.kind === "collection" && primary.state === "rejected"
              ? strings.tripHome.collections.resend
              : format(t.pay, { name: payRowName(primary, holder, strings.settlement.pool), amount: formatBaht(primary.satang) })}
          </Link>
          <p className="m-0 mt-space-4 text-center text-small text-ink-muted text-pretty">{t.comeBack}</p>
        </div>
      ) : null}
      {items.later.rows.length > 0 ? (
        <Section title={t.early}>
          <List>
            {items.later.rows.map((row) => (
              <CollectionPayItem
                key={row.id}
                row={row}
                moneyHolderName={holder}
                end={
                  <Link href={fromPayHref(row.href!)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                    {format(strings.tripHome.collections.pay, { amount: formatBaht(row.satang) })}
                  </Link>
                }
              />
            ))}
          </List>
        </Section>
      ) : null}
    </main>
  );
}
