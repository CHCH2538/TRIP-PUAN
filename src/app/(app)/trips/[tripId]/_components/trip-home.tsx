// A server component (client leaves only: Avatar). Slots are rendered by the page.
import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, Clock, Handshake, List as ListIcon, Lock, Plus, UserRoundCheck, UserRoundPlus, Users, Wallet } from "lucide-react";
import { Amount, Avatar, Banner, buttonVariants, Icon, List, ListRow, RowIcon, Section } from "@/components/tp";
import { formatBaht } from "@/domain/money";
import { format, getStrings } from "@/strings";
import { BalanceRow } from "./balance-row";
import { CollectionDues } from "./collection-dues";
import { TripHomeHero } from "./trip-home-hero";
import { TripTabs } from "./trip-tabs";
import type { HomePhase, ItineraryItem, TripHomeProps } from "./types";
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

/** "วันนี้": up to two of today's Itinerary items, a time kept with its title. Opens today's day on the Itinerary. */
function TodayRow({ items, href, t }: { items: ItineraryItem[]; href: string; t: Strings["today"] }) {
  const sub = items
    .slice(0, 2)
    .map((item) => (item.time ? format(t.item, { title: item.title, time: item.time }) : item.title))
    .join(t.join);
  return (
    <List className="mt-space-4">
      <ListRow href={href} lead={<RowIcon icon={CalendarDays} />} title={t.title} sub={<span className="block truncate">{sub}</span>} />
    </List>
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
  // SUC-86: no Trip account yet. The Trip creator holds the Money holder role until a Member accepts it.
  const none = open ? props.noTripAccount : undefined;
  const n = strings.noTripAccount;
  // One banner per screen: a Shortfall, then a Money holder request (the viewer's to answer), then "no
  // Trip account yet" (by reader), then a waiting Slip (its Collection's pill still says so).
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
  ) : none?.askedName ? (
    <Banner
      variant="info"
      icon={Wallet}
      title={format(n.banner.askedTitle, { name: none.askedName })}
      body={format(n.banner.askedBody, { name: none.askedName })}
      className="mt-4"
    />
  ) : none?.locked ? (
    // A Pool expense locked the role with the Trip creator: nothing to choose, so no button.
    <Banner
      variant="info"
      icon={Wallet}
      title={viewer.isCreator ? n.locked.creatorTitle : format(n.locked.memberTitle, { creator: none.creatorName })}
      body={viewer.isCreator ? n.locked.creatorBody : n.locked.memberBody}
      className="mt-4"
    />
  ) : none && viewer.isCreator ? (
    // The action sits on the Banner's sun, outside its status region (as the Shortfall's).
    <div className="mt-4 bg-sun text-on-sun">
      <Banner variant="info" icon={Wallet} title={n.holdsForNow.creator} body={n.banner.creatorBody} />
      <div className="px-4 pb-3.5 pl-12">
        <Link href={hrefs.pickHolder ?? hrefs.members} className={buttonVariants({ variant: "secondary", block: true })}>
          <Icon icon={UserRoundPlus} size={18} />
          <span>{n.banner.choose}</span>
        </Link>
      </div>
    </div>
  ) : none ? (
    <Banner
      variant="info"
      icon={Wallet}
      title={format(n.holdsForNow.member, { creator: none.creatorName })}
      body={format(n.banner.memberBody, { creator: none.creatorName })}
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
  // SUC-86: where the Collections would be. Only the Trip creator can do something about it: their row
  // opens "เลือกคนถือเงิน". No Collection, payment or QR is offered anywhere on this screen meanwhile.
  // The viewer's own row reads "(ฉัน)" / "(you)", as every other row that names them.
  const creatorLabel = none ? (viewer.isCreator ? format(strings.members.list.me, { name: none.creatorName }) : none.creatorName) : "";
  const holderRow = none ? (
    <Section title={n.row.section}>
      <List>
        <ListRow
          href={viewer.isCreator && !none.locked ? (hrefs.pickHolder ?? hrefs.members) : undefined}
          lead={
            none.askedName ? (
              <Avatar name={none.askedName} size="sm" />
            ) : (
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center">
                <Icon icon={Wallet} />
              </span>
            )
          }
          title={
            none.locked
              ? format(n.locked.rowTitle, { creator: creatorLabel })
              : none.askedName ?? format(n.holdsForNow.short, { creator: creatorLabel })
          }
          sub={none.locked ? n.locked.rowSub : none.askedName ? n.row.askedSub : viewer.isCreator ? n.row.creatorSub : n.row.memberSub}
        />
      </List>
    </Section>
  ) : null;
  const balanceRow = balance ? <BalanceRow balance={balance} displayName={viewer.displayName} href={hrefs.balance} /> : null;
  const poolLog = <PoolLogSection slot={props.recentPoolLog} href={hrefs.poolLog} phase={phase} t={t} />;
  const today = phase === "trip" && itinerary?.length && hrefs.itinerary ? <TodayRow items={itinerary} href={hrefs.itinerary} t={t.today} /> : null;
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
          {none ? holderRow : dues(collections)}
          {balanceRow}
          {props.sidePaymentsOweSlot}
          {poolLog}
          {props.myAdvancesSlot}
          {props.sideExpensesSlot}
        </>
      );
      break;
    case "trip":
      body = (
        <>
          {balanceRow}
          {props.sidePaymentsOweSlot}
          {none ? holderRow : owedOrNew(stillOwed)}
          {props.spendingSlot}
          {poolLog}
          {props.myAdvancesSlot}
          {props.sideExpensesSlot}
          {today}
        </>
      );
      break;
    case "settling":
      body = (
        <>
          {props.settlementSlot}
          {none ? holderRow : viewer.canCreateCollection ? owedOrNew(stillOwed) : null}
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
        // SUC-86: with no Trip account the role is not chosen yet, so nobody wears its pill.
        isMoneyHolder={viewer.isMoneyHolder && !none}
        emptyPoolSub={none ? n.poolSub : undefined}
        tripsHref={hrefs.trips}
        settingsHref={hrefs.settings}
        archived={trip.archived ?? false}
        addExpenseHref={(viewer.isCreator || viewer.isMoneyHolder) && phase !== "closed" && !trip.archived ? hrefs.newExpense : undefined}
      />
      {open ? props.approvalsSlot : null}
      {open ? props.sidePaymentsAwaitingSlot : null}
      {props.receivingAccountSlot}
      {banner}
      {body}
      <TripTabs tripId={trip.tripId} phase={phase} current="mine" approvalsCount={props.approvalsCount} />
    </div>
  );
}
