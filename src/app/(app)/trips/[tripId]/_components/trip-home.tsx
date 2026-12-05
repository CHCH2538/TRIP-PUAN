// A server component (client leaves only: Avatar). Slots are rendered by the page.
import type { ReactNode } from "react";
import Link from "next/link";
import { Clock, Handshake, Home, List as ListIcon, Lock, Plus, UserRoundCheck, Users, Wallet } from "lucide-react";
import { Amount, Banner, buttonVariants, Icon, List, ListRow, RowIcon, Section, TabBar } from "@/components/tp";
import { formatBaht } from "@/domain/money";
import { format, getStrings } from "@/strings";
import { BalanceRow } from "./balance-row";
import { CollectionDues } from "./collection-dues";
import { ItineraryNext } from "./itinerary-next";
import { TripHomeHero } from "./trip-home-hero";
import type { HomePhase, TripHomeProps } from "./types";
import { useStrings } from "@/strings/use-strings";

export type { TripHomeProps } from "./types";

type Strings = ReturnType<typeof getStrings>["tripHome"];

function PoolLogSection({
  slot,
  href,
  phase,
  t,
}: {
  slot: ReactNode;
  href: string;
  phase: HomePhase;
  t: Strings;
}) {
  const empty = slot === null || slot === undefined || slot === false;
  return (
    <Section title={t.poolLog.title} link={{ href, label: t.poolLog.all }}>
      {empty ? (
        <p className="m-0 mt-3 text-[15px] leading-[1.5] text-ink-muted">
          {phase === "pre-trip" ? t.poolLog.emptyPreTrip : t.poolLog.empty}
        </p>
      ) : (
        slot
      )}
    </Section>
  );
}

function ClosedBody({ props, t }: { props: TripHomeProps; t: Strings }) {
  const c = t.closed;
  const cs = useStrings().closeTrip.closed;
  const settled = props.closedSettlement;
  const stat = (label: string, satang: number) => (
    <div className="border-t-2 border-ink pt-2 pb-3">
      <p className="m-0 text-small text-ink-muted">{label}</p>
      <Amount satang={satang} size="sm" className="mt-1 block text-[20px]" />
    </div>
  );
  return (
    <>
      <div className="mt-space-5 grid grid-cols-2 gap-x-4">
        {stat(c.collected, props.pool.collectedSatang)}
        {stat(c.spent, props.pool.spentSatang)}
      </div>
      <List className="mt-2">
        {settled ? (
          <ListRow
            href={settled.href}
            chevron
            lead={<RowIcon icon={Handshake} />}
            title={cs.settlement}
            sub={
              settled.received >= settled.total
                ? format(cs.settlementAll, { total: settled.total })
                : format(cs.settlementPart, { done: settled.received, total: settled.total })
            }
          />
        ) : null}
        <ListRow
          href={props.hrefs.poolLog}
          chevron
          lead={<RowIcon icon={ListIcon} />}
          title={c.poolLog}
          sub={c.poolLogSub}
        />
        <ListRow
          href={props.hrefs.members}
          chevron
          lead={<RowIcon icon={Users} direction="in" />}
          title={c.members}
          sub={format(c.membersSub, { count: props.trip.memberCount })}
        />
      </List>
      {props.closedShareSlot ? <div className="mt-4">{props.closedShareSlot}</div> : null}
      <p className="m-0 mt-4 flex items-center gap-2 text-small text-ink-muted">
        <Icon icon={Lock} size={16} />
        {c.locked}
      </p>
    </>
  );
}

/**
 * S06 Trip home: money status at a glance, one screen whose body changes by phase.
 * Pre-trip: my Collections and who has paid. Trip: what is left and what was spent.
 * Settling: my Balance and Settlement. Closed: a read-only summary.
 */
export function TripHome(props: TripHomeProps) {
  const strings = useStrings();
  const t = strings.tripHome;
  const { trip, phaseInfo, viewer, pool, collections, balance, itinerary, hrefs, moneyHolderName } = props;
  const phase = phaseInfo.phase;
  const open = phase !== "closed";

  const waiting = collections.some((c) => c.viewer.status === "waiting");
  const shortfall = phase === "trip" && pool.shortfallSatang > 0;
  const request = open ? props.moneyHolderRequest : undefined;
  // One banner per screen: a Shortfall, then a Money holder request (the viewer's to answer), then a
  // waiting Slip (its Collection's pill still says so).
  // The Trip creator and the Money holder get a way to cover the Shortfall: a new Collection, prefilled
  // (`?topUp=1`). The action sits on the Banner's tomato, outside its status region.
  const banner = shortfall ? (
    <div className="mt-4 bg-tomato text-on-tomato">
      <Banner
        title={format(t.banner.shortfallTitle, { amount: formatBaht(pool.shortfallSatang) })}
        body={format(t.banner.shortfallBody, { holder: moneyHolderName })}
      />
      {viewer.canCreateCollection ? (
        <div className="px-4 pb-3.5 pl-12">
          <Link href={`${hrefs.newCollection}?topUp=1`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Icon icon={Plus} size={18} />
            <span>{t.banner.topUp}</span>
          </Link>
        </div>
      ) : null}
    </div>
  ) : request ? (
    <Banner
      variant="info"
      icon={UserRoundCheck}
      href={request.href}
      title={format(strings.members.request.title, { name: request.requestedBy })}
      body={strings.members.request.tripHomeBody}
      className="mt-4"
    />
  ) : waiting && (phase === "pre-trip" || phase === "trip") ? (
    <Banner
      variant="info"
      icon={Clock}
      title={t.banner.waitingTitle}
      body={format(t.banner.waitingBody, { holder: moneyHolderName })}
      className="mt-4"
    />
  ) : null;

  const dues = (list: typeof collections, empty?: "allPaid") => (
    <CollectionDues
      collections={list}
      empty={empty}
      moneyHolderName={moneyHolderName}
      canCreateCollection={viewer.canCreateCollection}
      newCollectionHref={hrefs.newCollection}
      inviteHref={hrefs.invite}
      viewOnly={viewer.isLeft}
    />
  );
  const balanceRow = balance ? <BalanceRow balance={balance} displayName={viewer.displayName} href={hrefs.balance} /> : null;
  const poolLog = <PoolLogSection slot={props.recentPoolLog} href={hrefs.poolLog} phase={phase} t={t} />;
  const itineraryNext = itinerary ? (
    <ItineraryNext items={itinerary} href={hrefs.itinerary} addHref={viewer.isCreator ? hrefs.newItinerary : undefined} />
  ) : null;
  // During the Trip, only Collections someone still owes stay on the home.
  const stillOwed = collections.filter((c) => c.paidCount < c.memberCount);
  // The Trip creator and the Money holder always keep a way into a new Collection (the section head
  // link), in every open phase; with nothing left to pay, the head stands over "จ่ายครบทุกรอบแล้ว".
  // Everyone else sees the section only while a Collection is still owed (Trip) or never (Settling).
  const owedOrNew = (owed: typeof collections) =>
    owed.length > 0 ? dues(owed) : viewer.canCreateCollection ? dues([], "allPaid") : null;

  let body: ReactNode;
  switch (phase) {
    case "pre-trip":
      body = (
        <>
          {dues(collections)}
          {balanceRow}
          {poolLog}
          {props.myAdvancesSlot}
          {props.sideExpensesSlot}
          {itineraryNext}
        </>
      );
      break;
    case "trip":
      body = (
        <>
          {balanceRow}
          {owedOrNew(stillOwed)}
          {props.spendingSlot}
          {poolLog}
          {props.myAdvancesSlot}
          {props.sideExpensesSlot}
          {itineraryNext}
        </>
      );
      break;
    case "settling":
      body = (
        <>
          {props.settlementSlot}
          {viewer.canCreateCollection ? owedOrNew(stillOwed) : null}
          {poolLog}
          {props.myAdvancesSlot}
          {props.sideExpensesSlot}
        </>
      );
      break;
    case "closed":
      body = (
        <>
          <ClosedBody props={props} t={t} />
          {props.myAdvancesSlot}
          {props.sideExpensesSlot}
        </>
      );
      break;
  }

  return (
    <div className="pb-28">
      <TripHomeHero
        trip={trip}
        phaseInfo={phaseInfo}
        pool={pool}
        closedUnsettled={props.closedSettlement ? props.closedSettlement.total - props.closedSettlement.received : 0}
        balance={balance}
        isCreator={viewer.isCreator}
        isMoneyHolder={viewer.isMoneyHolder}
        tripsHref={hrefs.trips}
        settingsHref={hrefs.settings}
        archived={trip.archived ?? false}
        addExpenseHref={(viewer.isCreator || viewer.isMoneyHolder) && phase !== "closed" && !trip.archived ? hrefs.newExpense : undefined}
      />
      {open ? props.approvalsSlot : null}
      {props.receivingAccountSlot}
      {banner}
      {body}
      <TabBar
        className="fixed inset-x-0 bottom-[calc(var(--tab-bar-gap)+env(safe-area-inset-bottom))] z-20 mx-auto w-[min(398px,calc(100%-32px))]"
        items={[
          { href: `/trips/${encodeURIComponent(trip.tripId)}`, label: t.tabs.home, icon: Home, current: true, count: props.approvalsCount },
          { href: hrefs.poolLog, label: t.tabs.poolLog, icon: Wallet },
          { href: hrefs.members, label: t.tabs.members, icon: Users },
        ]}
      />
    </div>
  );
}
