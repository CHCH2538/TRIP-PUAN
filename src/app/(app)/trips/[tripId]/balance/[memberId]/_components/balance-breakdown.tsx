// A server component (no client leaves). Presentational only: the page passes every figure.
import type { ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CircleCheck,
  CircleMinus,
  CirclePlus,
  Clock,
  List as ListIcon,
  type LucideIcon,
} from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Icon } from "@/components/tp/icon";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { Section } from "@/components/tp/section";
import { TopBar } from "@/components/tp/top-bar";
import { formatBaht } from "@/domain/money";
import { dateLabel, formatDate } from "@/domain/dates";
import { cn } from "@/lib/utils";
import { format, getStrings } from "@/strings";
import {
  groupByDay,
  ResultBlock,
} from "../../../pool-log/_components/day-group";
import { LeftMemberBanner } from "../../../../_components/left-member-banner";
import { LeftPill } from "../../../../_components/left-pill";
import { customCollectionName } from "../../../pool-log/_components/pool-log-list";
import { balanceWord, type BalanceWord } from "./balance-word";
import {
  BALANCE_EFFECT,
  type BalanceBreakdownProps,
  type BalanceItem,
  type HomePhase,
} from "./types";
import { useLocale, useStrings } from "@/strings/use-strings";

export type { BalanceBreakdownProps, BalanceItem } from "./types";
export { BALANCE_EFFECT } from "./types";

type Strings = ReturnType<typeof getStrings>["balance"];
/** The words of a no-pool Trip (SUC-113); undefined on a pool Trip. */
type NoPoolStrings = ReturnType<typeof getStrings>["noPool"]["balance"] | undefined;

/**
 * The hero's look follows the sign, as the Pills do, and the word and icon always say it too:
 * owed is a solid sun block, owes a dashed outline (like the "owes" Pill), even a solid outline.
 */
const HERO: Record<
  BalanceWord,
  { box: string; disc: string; icon: LucideIcon }
> = {
  owed: {
    box: "border-sun bg-sun text-on-sun",
    disc: "border-2 border-current opacity-40",
    icon: CirclePlus,
  },
  owes: { box: "border-dashed border-ink", disc: "bg-sun", icon: CircleMinus },
  even: { box: "border-ink", disc: "bg-sun", icon: CircleCheck },
};

function phaseNote(phase: HomePhase, t: Strings, np: NoPoolStrings): string {
  switch (phase) {
    case "pre-trip":
    case "trip":
      return np?.phase ?? t.phase.open;
    case "settling":
      return t.phase.settling;
    case "closed":
      return t.phase.closed;
  }
}

/** One term of the equation, kept on one line so the line breaks only between terms. */
const Term = ({ children }: { children: ReactNode }) => (
  <span className="whitespace-nowrap">{children}</span>
);

function BalanceHero({
  balanceSatang,
  totals,
  t,
  np,
}: Pick<BalanceBreakdownProps, "balanceSatang" | "totals"> & { t: Strings; np: NoPoolStrings }) {
  // Paid in, and nothing else recorded: a positive Balance is only money paid in. Like the home row
  // it shows no sign and no "ได้คืน", so it never reads as a refund. An Advance or a Side expense
  // paid for others is money owed back, so it reads as ได้คืน.
  const beyondPaidIn =
    totals.sharesSatang + totals.advancesSatang + totals.sideExpensesPaidSatang + totals.repaidSatang + Math.abs(totals.sidePaymentsSatang ?? 0) > 0;
  const paidOnly = balanceSatang > 0 && !beyondPaidIn;
  // Nothing recorded yet: say so, rather than "ลงตัวแล้ว" over an equation of zeros.
  const nothing = balanceSatang === 0 && totals.paidInSatang === 0 && !beyondPaidIn;
  const word = balanceWord(balanceSatang);
  const look = HERO[paidOnly ? "even" : word];
  // Eleven characters or more (−฿123,456.78) step down so the amount fits a 375px screen.
  const long = formatBaht(balanceSatang, { plus: !paidOnly }).length > 10;
  return (
    <div
      className={cn(
        "relative isolate mt-2 overflow-hidden border-2 px-5 pt-4 pb-5",
        look.box,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute -top-12 -right-10 -z-10 size-[132px] rounded-full",
          look.disc,
        )}
      />
      <p className="m-0 flex items-center gap-1.5 text-label">
        <Icon icon={look.icon} size={18} strokeWidth={2.5} />
        {nothing
          ? t.summary.nothingRecorded
          : paidOnly
            ? t.paidOnly.word
            : t.word[word]}
      </p>
      <p className="m-0 mt-2">
        <Amount
          satang={balanceSatang}
          size="lg"
          plus={!paidOnly}
          className={long ? "text-[32px]" : undefined}
        />
      </p>
      {nothing ? null : (
        <p className="m-0 mt-3 text-[14px] leading-[1.5] font-medium">
          {paidOnly ? (
            t.paidOnly.note
          ) : (
            <>
              {np && totals.paidInSatang === 0 ? null : (
                <>
                  <Term>
                    {t.hero.paidIn}{" "}
                    <Amount satang={totals.paidInSatang} size="inline" />
                  </Term>{" "}
                </>
              )}
              {totals.advancesSatang > 0 ? (
                <>
                  +{" "}
                  <Term>
                    {t.hero.advances}{" "}
                    <Amount satang={totals.advancesSatang} size="inline" />
                  </Term>{" "}
                </>
              ) : null}
              {totals.sideExpensesPaidSatang > 0 ? (
                <>
                  {np && totals.paidInSatang === 0 ? null : <>+{" "}</>}
                  <Term>
                    {np?.paidForOthers ?? t.hero.sideExpensesPaid}{" "}
                    <Amount satang={totals.sideExpensesPaidSatang} size="inline" />
                  </Term>{" "}
                </>
              ) : null}
              −{" "}
              <Term>
                {t.hero.shares}{" "}
                <Amount satang={totals.sharesSatang} size="inline" />
              </Term>{" "}
              {totals.sidePaymentsSatang ? (
                <>
                  {totals.sidePaymentsSatang > 0 ? "+" : "−"}{" "}
                  <Term>
                    {np?.transfers ?? t.hero.sidePayments}{" "}
                    <Amount satang={Math.abs(totals.sidePaymentsSatang)} size="inline" />
                  </Term>{" "}
                </>
              ) : null}
              {totals.repaidSatang > 0 ? (
                <>
                  −{" "}
                  <Term>
                    {t.hero.repaid}{" "}
                    <Amount satang={totals.repaidSatang} size="inline" />
                  </Term>{" "}
                </>
              ) : null}
              <Term>
                = <Amount satang={balanceSatang} size="inline" plus />
              </Term>
            </>
          )}
        </p>
      )}
    </div>
  );
}

/** One record: the round ink tile for money paid in, the square sun tile for a share; sign and word at the end. */
function BalanceItemRow({ item, t, np }: { item: BalanceItem; t: Strings; np: NoPoolStrings }) {
  const locale = useLocale();
  const effect = BALANCE_EFFECT[item.kind];
  const plus = effect === "plus";
  let title: string;
  let sub: ReactNode;
  // The word beside the amount: what kind of money it is, never the sign alone.
  let word = plus ? t.row.in : t.row.out;
  switch (item.kind) {
    case "collectionPayment":
      title = format(t.row.payment, {
        number: item.collection.collectionNumber,
      });
      sub = customCollectionName(item.collection) ?? t.row.paymentSub;
      break;
    case "poolPayment": {
      title = t.row.poolPayment;
      const day = dateLabel(item.receivedDate, locale) ?? "";
      sub = item.via === "slip" ? format(t.row.poolPaymentSub, { date: day }) : day;
      break;
    }
    case "poolExpenseShare":
      title = item.expense.title;
      sub = format(t.row.shareSub, {
        category: item.expense.categoryName,
        count: item.expense.shareCount,
        total: formatBaht(item.expense.satang),
      });
      break;
    case "advance":
      title = item.advance.title;
      sub = format(t.row.advanceSub, { category: item.advance.categoryName, count: item.advance.shareCount });
      word = item.advance.ownMoney ? t.row.ownMoney : t.row.advance;
      break;
    case "advanceShare":
      title = item.advance.title;
      sub = format(item.advance.ownMoney ? t.row.ownMoneyShareSub : t.row.advanceShareSub, {
        name: item.advance.paidByName,
        count: item.advance.shareCount,
        total: formatBaht(item.advance.satang),
      });
      break;
    case "payback":
      title = t.row.payback;
      sub = item.advance.title || t.row.deletedAdvance;
      word = t.row.paidBack;
      break;
    case "takeBack":
      title = t.row.takeBack;
      sub = item.costGone ? t.row.deletedOwnMoneyCost : t.row.takeBackSub;
      word = t.row.paidBack;
      break;
    case "sideExpensePaid":
      title = item.sideExpense.title;
      sub = format(np?.paidSub ?? t.row.sideExpenseSub, { count: item.sideExpense.shareCount, total: formatBaht(item.sideExpense.satang) });
      word = t.row.sideExpensePaid;
      break;
    case "sideExpenseShare":
      title = item.sideExpense.title;
      {
        const share = { name: item.sideExpense.paidByName, count: item.sideExpense.shareCount, total: formatBaht(item.sideExpense.satang) };
        // The figures first, as on the viewer's own bills: a long name is what ends in "…".
        sub = np ? `${format(np.shareSub, share)} · ${format(np.paidBy, share)}` : format(t.row.sideExpenseShareSub, share);
      }
      break;
    case "sidePaymentSent":
    case "sidePaymentReceived":
      title = item.kind === "sidePaymentSent" ? format(np?.sent ?? t.row.sidePaymentSent, { name: item.otherName }) : format(np?.received ?? t.row.sidePaymentReceived, { name: item.otherName });
      sub = format(np?.transferSub ?? t.row.sidePaymentSub, { count: item.itemCount });
      word = np?.transferWord ?? t.row.sidePaymentWord;
      break;
    default: {
      // A new kind must be drawn here before it compiles.
      const unhandled: never = item;
      throw new Error(
        `Unknown Balance item: ${String((unhandled as { kind: string }).kind)}`,
      );
    }
  }
  return (
    <ListRow
      href={item.href}
      chevron={Boolean(item.href)}
      lead={
        <RowIcon
          icon={plus ? ArrowDownLeft : ArrowUpRight}
          direction={plus ? "in" : "out"}
        />
      }
      title={title}
      // SUC-113: on a no-pool Trip every row is two lines high.
      oneLine={np !== undefined}
      sub={sub}
      end={
        <>
          <Amount
            satang={plus ? item.satang : -item.satang}
            plus={plus}
            size="sm"
          />
          <span className="text-small text-ink-muted">{word}</span>
        </>
      }
    />
  );
}

/** A day inside the list's section: h3 under the section's h2, same look as the Pool log's days. */
function DayHeading({ day }: { day: string }) {
  const locale = useLocale();
  return (
    <h3 className="m-0 mt-[22px] mb-1 flex items-center gap-2.5 text-[14px] leading-[1.4] font-bold after:h-0.5 after:flex-1 after:bg-ink after:content-['']">
      {formatDate(day, locale)}
    </h3>
  );
}

/**
 * SUC-24: one Member's Balance and every record behind it. The hero gives the Balance with a word
 * and an icon (never colour alone) and the equation; the list is grouped by Bangkok day, newest
 * first, and each row opens its record. No share button: a Balance never goes to the LINE group.
 */
export function BalanceBreakdown({
  member,
  isViewer,
  balanceSatang,
  totals,
  items,
  pendingSatang,
  phase,
  archived = false,
  moneyHolderName,
  hrefs,
  isNoPool = false,
}: BalanceBreakdownProps) {
  const strings = useStrings();
  const t = strings.balance;
  const np = isNoPool ? strings.noPool.balance : undefined;
  const title = isViewer
    ? t.title.viewer
    : format(t.title.other, { name: member.displayName });

  return (
    <div>
      <TopBar title={title} backHref={hrefs.back} />
      {member.isLeft ? isViewer ? archived ? null : <LeftMemberBanner className="mb-3" /> : <LeftPill className="mb-3" /> : null}
      <BalanceHero balanceSatang={balanceSatang} totals={totals} t={t} np={np} />
      <p className="m-0 mt-2 text-small text-ink-muted">
        {phaseNote(phase, t, np)}
      </p>

      {pendingSatang && pendingSatang > 0 ? (
        <div className="mt-4 flex items-start gap-3 border-l-4 border-ink px-4 py-3">
          <Icon icon={Clock} className="mt-0.5 shrink-0" />
          <p className="m-0 min-w-0">
            <span className="block text-[15px] leading-[1.35] font-bold">
              {format(t.pending.title, { amount: formatBaht(pendingSatang) })}
            </span>
            <span className="block text-[14px] leading-[1.45] text-ink-muted">
              {format(t.pending.body, { holder: moneyHolderName })}
            </span>
          </p>
        </div>
      ) : null}

      <Section
        title={t.list.title}
        link={{ href: hrefs.poolLog, label: np?.seeSpending ?? t.list.poolLog, named: true }}
      >
        {items.length === 0 ? (
          <ResultBlock
            icon={ListIcon}
            title={np?.empty ?? t.empty.title}
            body={
              np
                ? np.emptyBody
                : isViewer
                ? t.empty.viewer
                : format(t.empty.other, { name: member.displayName })
            }
          />
        ) : (
          groupByDay(items).map((group) => (
            <div key={group.day}>
              <DayHeading day={group.day} />
              <List>
                {group.items.map((item) => (
                  <BalanceItemRow key={item.itemId} item={item} t={t} np={np} />
                ))}
              </List>
            </div>
          ))
        )}
      </Section>
    </div>
  );
}
