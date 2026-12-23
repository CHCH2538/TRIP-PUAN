// A server component (client leaves only: Avatar). Slots are rendered by the page.
import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, Clock, Handshake, List as ListIcon, Lock, ReceiptText, UserRoundCheck, UserRoundPlus, Users, Wallet } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { buttonVariants } from "@/components/tp/button-variants";
import { Icon } from "@/components/tp/icon";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { Section } from "@/components/tp/section";
import { Sticker } from "@/components/tp/sticker";
import { cn } from "@/lib/utils";
import { format, getStrings } from "@/strings";
import { addExpenseOptions, anyAddExpense } from "./add-expense";
import { SideExpenseRow } from "../side-expenses/_components/side-expense-list";
import { BalanceRow } from "./balance-row";
import { BudgetByPerson, BudgetLine } from "./budget-line";
import { CollectionsEmpty } from "./collections-empty";
import { PayBox } from "./pay-box";
import { payItems } from "./pay-items";
import { TripHomeHero } from "./trip-home-hero";
import { TripTabs } from "./trip-tabs";
import type { ItineraryItem, TripHomeProps } from "./types";
import { useStrings } from "@/strings/use-strings";

export type { TripHomeProps } from "./types";

type Strings = ReturnType<typeof getStrings>["tripHome"];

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
  const strings = useStrings();
  const cs = strings.closeTrip.closed;
  const { noPool } = props;
  const settled = props.closedSettlement;
  const stat = (label: string, satang: number) => (
    <div className="border-t-2 border-ink pt-2 pb-3">
      <p className="m-0 text-small text-ink-muted">{label}</p>
      <Amount satang={satang} size="sm" className="mt-1 block text-[20px]" />
    </div>
  );
  return (
    <>
      {noPool ? (
        <BudgetLine {...noPool.spending} className="mt-space-5" />
      ) : (
        <div className="mt-space-5 grid grid-cols-2 gap-x-4">
          {stat(c.collected, props.pool.collectedSatang)}
          {stat(c.spent, props.pool.spentSatang)}
        </div>
      )}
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
        {noPool ? (
          <ListRow href={noPool.spendingHref} chevron lead={<RowIcon icon={ReceiptText} />} title={strings.noPool.home.seeSpending} />
        ) : (
          <ListRow
            href={props.hrefs.poolLog}
            chevron
            lead={<RowIcon icon={ListIcon} />}
            title={c.poolLog}
            sub={c.poolLogSub}
          />
        )}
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
 * S06 Trip home (ของฉัน, SUC-102 B1): what I owe and my Balance, one screen whose body changes by phase.
 * Pre-trip and Trip: the pay box, my Balance, today's plan. Settling: the pay box (my transfers), what I
 * receive, the share and the close, my Balance. Closed: a read-only summary.
 * The Pool wallet's figures, Collections, spending and the log are on the กองกลาง tab.
 */
export function TripHome(props: TripHomeProps) {
  const strings = useStrings();
  const t = strings.tripHome;
  const { trip, phaseInfo, viewer, collections, balance, itinerary, hrefs, moneyHolderName, noPool } = props;
  const phase = phaseInfo.phase;
  const open = phase !== "closed";

  const waiting = collections.some((c) => c.viewer.status === "waiting");
  const request = open ? props.moneyHolderRequest : undefined;
  // SUC-86: no Trip account yet. The Trip creator holds the Money holder role until a Member accepts it.
  const none = open ? props.noTripAccount : undefined;
  const n = strings.noTripAccount;
  // One banner per screen: a Money holder request (the viewer's to answer), then "no Trip account yet"
  // (by reader), then a waiting Slip (its Collection's pill still says so). The Shortfall's is on the กองกลาง tab.
  const banner = request ? (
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
              <Avatar name={none.askedName} />
            ) : (
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center">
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
  const balanceRow = balance ? <BalanceRow balance={balance} displayName={viewer.displayName} href={hrefs.balance} isNoPool={noPool !== undefined} /> : null;
  const today = phase === "trip" && itinerary?.length && hrefs.itinerary ? <TodayRow items={itinerary} href={hrefs.itinerary} t={t.today} /> : null;
  // SUC-102: what I owe now. One model with the pay screen; the Trip home reads nothing more for it.
  const items = payItems({
    tripId: trip.tripId,
    phase,
    viewOnly: viewer.isLeft,
    holderChanging: props.holderChanging,
    collections,
    sidePayments: props.sidePayments ?? null,
    transfers: props.transfers ?? [],
  });
  const payBox = <PayBox items={items} phase={phase} tripId={trip.tripId} moneyHolderName={moneyHolderName} />;
  // With no Collection yet the Trip creator and the Money holder start one; everyone else waits, inside the box.
  const collectingNotStarted =
    collections.length === 0 ? (
      viewer.canCreateCollection ? (
        <CollectionsEmpty newCollectionHref={hrefs.newCollection} inviteHref={hrefs.invite} />
      ) : (
        <PayBox items={items} phase={phase} tripId={trip.tripId} moneyHolderName={moneyHolderName} waitForCollection />
      )
    ) : null;

  // SUC-113: with no pool only Side expenses and Settlement transfers can be owed, and an empty box would
  // speak of Collections: it shows only when there is something to pay.
  const noPoolPayBox = noPool && items.rows.length > 0 ? payBox : null;
  const spendingLine = noPool ? (
    <>
      <BudgetLine {...noPool.spending} ownBudgetHref={noPool.ownBudgetHref} className="mt-space-5" />
      {noPool.spending.budget?.type === "split" ? <BudgetByPerson budget={noPool.spending.budget} className="border-t-0 pt-0" /> : null}
    </>
  ) : null;
  const recentBills =
    noPool && noPool.bills.length > 0 ? (
      <Section title={strings.noPool.home.recent} link={{ href: noPool.spendingHref, label: strings.noPool.home.seeAll }} className="border-t-0 pt-0">
        <List>
          {noPool.bills.map((row) => (
            <SideExpenseRow key={row.sideExpenseId} row={row} isNoPool />
          ))}
        </List>
      </Section>
    ) : noPool && noPool.spending.totalSatang === 0 ? (
      <section aria-labelledby="bills-empty" className="mt-space-6 grid justify-items-center text-center">
        <Sticker id="money_with_wings" size={96} />
        <h2 id="bills-empty" className="m-0 mt-3 text-[19px] leading-[1.35] font-bold">
          {strings.noPool.spending.empty}
        </h2>
        <p className="m-0 mt-1.5 max-w-[32ch] text-[15px] leading-[1.5] text-ink-muted">{strings.noPool.spending.emptyBody}</p>
        {viewer.isCreator ? (
          <Link href={hrefs.invite} className={cn(buttonVariants({ variant: "secondary", block: true }), "mt-5")}>
            {strings.tripHome.collections.empty.invite}
          </Link>
        ) : null}
      </section>
    ) : null;

  let body: ReactNode;
  switch (phase) {
    case "pre-trip":
    case "trip":
      body = noPool ? (
        <>
          {noPoolPayBox}
          {spendingLine}
          {recentBills}
          {balanceRow}
          {today}
        </>
      ) : (
        <>
          {none ? holderRow : (collectingNotStarted ?? payBox)}
          {balanceRow}
          {today}
        </>
      );
      break;
    case "settling":
      body = noPool ? (
        <>
          {props.transfers ? noPoolPayBox : null}
          {props.settlementSlot}
          {spendingLine}
          {balanceRow}
        </>
      ) : (
        <>
          {/* Before the Settlement starts (or while it asks to be read again), its own section takes the box's place. */}
          {none ? holderRow : props.transfers ? payBox : null}
          {props.settlementSlot}
          {balanceRow}
        </>
      );
      break;
    case "closed":
      body = <ClosedBody props={props} t={t} />;
      break;
  }

  return (
    <div className="pb-28">
      <TripHomeHero
        trip={trip}
        phaseInfo={phaseInfo}
        isCreator={viewer.isCreator}
        // SUC-86: with no Trip account the role is not chosen yet, so nobody wears its pill.
        isMoneyHolder={viewer.isMoneyHolder && !none}
        tripsHref={hrefs.trips}
        settingsHref={hrefs.settings}
        archived={trip.archived ?? false}
        addExpenseHref={anyAddExpense(addExpenseOptions({ viewer, phase, archived: trip.archived })) ? hrefs.addExpense : undefined}
        addExpenseLabel={noPool ? strings.noPool.spending.add : undefined}
      />
      {open ? props.approvalsSlot : null}
      {open ? props.sidePaymentsAwaitingSlot : null}
      {props.receivingAccountSlot}
      {banner}
      {body}
      <TripTabs tripId={trip.tripId} phase={phase} current="mine" badges={props.tabBadges} isNoPool={noPool !== undefined} />
    </div>
  );
}
