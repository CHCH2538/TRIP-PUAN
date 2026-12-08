// SUC-24 Balance for the design system preview (dev only): the breakdown and S16 with Balances.
// Server components, like the screens.
import type { ReactNode } from "react";
import { BalanceBreakdown } from "@/app/(app)/trips/[tripId]/balance/[memberId]/_components/balance-breakdown";
import {
  breakdownProps,
  ITEMS,
  payment,
  share,
  SUMMARY_ROWS,
} from "@/app/(app)/trips/[tripId]/balance/[memberId]/_components/balance-fixtures";
import type { BalanceItem } from "@/app/(app)/trips/[tripId]/balance/[memberId]/_components/types";
import {
  BalanceSummary,
  type BalanceSummaryRow,
} from "@/app/(app)/trips/[tripId]/members/_components/balance-summary";
import { TopBar } from "@/components/tp/top-bar";

function State({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div id={`balance-${id}`} className="mt-6 scroll-mt-4">
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      <div className="border-2 border-dashed border-line px-4 pb-4">
        {children}
      </div>
    </div>
  );
}

/** Owes: the same payments, a bigger last night out. */
/** Newest first, as the server sorts them. */
const newestFirst = (items: BalanceItem[]) => items.toSorted((a, b) => b.at.localeCompare(a.at));

const OWES_ITEMS: BalanceItem[] = newestFirst([
  share("e5", "2027-04-07T11:00:00Z", "ยากินิกุมื้อเย็น", 4_200_000, 6, "อาหาร"),
  share(
    "e4",
    "2027-04-07T02:00:00Z",
    "ตั๋วรถไฟไปคามาคุระ",
    1_560_000,
    6,
    "เดินทาง",
  ),
  share("e6", "2027-04-05T09:00:00Z", "ค่าโรงแรมคืนที่ 3", 3_600_000, 6, "ที่พัก"),
  ...ITEMS,
]);

/** Even: paid in exactly the shares. */
const EVEN_ITEMS: BalanceItem[] = [
  share("e7", "2027-04-04T05:00:00Z", "ค่าที่พักทั้งทริป", 6_000_000, 6, "ที่พัก"),
  payment(1, "2027-01-03T08:15:00Z", 1_000_000),
];

const LONG_ITEMS: BalanceItem[] = Array.from({ length: 18 }, (_, i) =>
  share(
    `l${i}`,
    `2027-04-${String(7 - Math.floor(i / 4)).padStart(2, "0")}T${String(12 - (i % 4) * 2).padStart(2, "0")}:00:00Z`,
    i === 2
      ? "ค่าเช่ารถตู้พร้อมคนขับไปภูเขาไฟฟูจิและทะเลสาบคาวากุจิโกะทั้งวัน รวมค่าทางด่วน"
      : `รายจ่ายที่ ${18 - i}`,
    120_000 + i * 37_000,
    i % 3 === 0 ? 4 : 6,
    i % 2 ? "อาหาร" : "ช้อปปิ้งของฝากและของใช้ระหว่างทาง",
  ),
).concat([
  payment(
    2,
    "2027-01-10T04:00:00Z",
    500_000,
    "ค่ามัดจำที่พักเรียวกังกับตั๋วรถไฟชินคันเซ็นทั้งทริป",
  ),
  payment(1, "2027-01-03T08:15:00Z", 1_000_000),
]);

const MIXED_ROWS: BalanceSummaryRow[] = [
  ...SUMMARY_ROWS.slice(0, 5),
  { ...SUMMARY_ROWS[5]!, isCreator: false },
  {
    memberId: "m6",
    displayName: "จูน",
    isViewer: false,
    isNameOnly: true,
    hasShares: false,
    balanceSatang: null,
    href: "#balance-summary-mixed",
  },
  {
    memberId: "m9",
    displayName: "เอ็ม",
    isViewer: false,
    isNameOnly: false,
    hasShares: true,
    balanceSatang: 0,
    href: "#balance-summary-mixed",
  },
  {
    memberId: "m7",
    displayName: "ฟ้า",
    isViewer: false,
    isNameOnly: false,
    isLeft: true,
    hasShares: true,
    balanceSatang: -45_000,
    href: "#balance-summary-mixed",
  },
  {
    memberId: "m8",
    displayName: "วรรณวิสาข์ (ลูกพี่ลูกน้องของต้น)",
    isViewer: false,
    isNameOnly: true,
    isPendingMoneyHolder: true,
    hasShares: false,
    balanceSatang: 45_000,
    href: "#balance-summary-mixed",
  },
];

const NULL_ROWS: BalanceSummaryRow[] = SUMMARY_ROWS.map((row) => ({
  ...row,
  hasShares: false,
  balanceSatang: null,
}));

/** Pre-trip: money paid in, no expense shared to anyone yet (one Member still to pay). */
const PAID_ONLY_ROWS: BalanceSummaryRow[] = SUMMARY_ROWS.map((row, i) => ({
  ...row,
  hasShares: false,
  balanceSatang: i === 2 ? null : [1_000_000, 1_500_000, 0, 1_000_000, 500_000, 1_000_000][i]!,
}));

/** Day 4 with a Shortfall: the Balances add up to −฿3,240. */
const SHORT_ROWS: BalanceSummaryRow[] = SUMMARY_ROWS.map((row, i) => ({
  ...row,
  balanceSatang: [53_000, -85_000, -86_000, -90_000, -70_000, -46_000][i]!,
}));

/** S16 as the page will render it: TopBar, then the summary. */
const Members = ({
  count,
  children,
}: {
  count: number;
  children: ReactNode;
}) => (
  <>
    <TopBar as="h2" title={`สมาชิก (${count})`} backHref="#balance" />
    {children}
  </>
);

export function BalanceDemos() {
  return (
    <>
      <p className="m-0 mt-2 text-small text-ink-muted" lang="en">
        BalanceBreakdown from trips/[tripId]/balance/[memberId]/_components and
        BalanceSummary from members/_components. Every Member sees every Balance
        in the app; none goes to the LINE group, so there is no share button.
      </p>

      <h3 className="m-0 mt-6 text-[15px] font-bold" lang="en">
        Breakdown
      </h3>
      <State id="own-owed" label="own · owed money (+, ได้คืน) · Trip phase">
        <BalanceBreakdown {...breakdownProps()} />
      </State>
      <State id="own-owes" label="own · owes (−, ต้องจ่าย) · Settling">
        <BalanceBreakdown
          {...breakdownProps({ items: OWES_ITEMS, phase: "settling" })}
        />
      </State>
      <State id="even" label="own · even (ลงตัวแล้ว) · Closed">
        <BalanceBreakdown
          {...breakdownProps({ items: EVEN_ITEMS, phase: "closed" })}
        />
      </State>
      <State id="other" label="someone else's (ยอดของต้น), from an S16 row">
        <BalanceBreakdown
          {...breakdownProps({
            isViewer: false,
            member: { memberId: "m0", displayName: "ต้น" },
            items: OWES_ITEMS.slice(0, 4).concat(
              payment(1, "2027-01-02T03:00:00Z", 2_000_000),
            ),
          })}
        />
      </State>
      <State id="empty" label="empty: nothing recorded yet · Pre-trip">
        <BalanceBreakdown
          {...breakdownProps({ items: [], phase: "pre-trip" })}
        />
      </State>
      <State
        id="pending"
        label="Pre-trip, paid in but nothing shared yet (no sign, as the home row) · a Slip waiting for the Money holder"
      >
        <BalanceBreakdown
          {...breakdownProps({
            items: ITEMS.slice(4),
            pendingSatang: 500_000,
            phase: "pre-trip",
          })}
        />
      </State>
      <State id="long" label="long list, long names and categories (stress)">
        <BalanceBreakdown
          {...breakdownProps({
            items: LONG_ITEMS,
            isViewer: false,
            member: { memberId: "m8", displayName: "วรรณวิสาข์" },
          })}
        />
      </State>

      <h3 className="m-0 mt-8 text-[15px] font-bold" lang="en">
        Summary (S16 with Balances)
      </h3>
      <State
        id="summary-mixed"
        label="mixed: roles, name-only, Left member, pending Money holder, null, zero, and one row with no share yet (no sign, and the help line says why)"
      >
        <Members count={MIXED_ROWS.length}>
          <BalanceSummary
            rows={MIXED_ROWS}
            poolSatang={0}
            shortfallSatang={0}
          />
        </Members>
      </State>
      <State
        id="summary-creator"
        label="Trip creator view: rows open the member sheet"
      >
        <Members count={SUMMARY_ROWS.length}>
          <BalanceSummary
            rows={SUMMARY_ROWS.map((row) => ({
              ...row,
              isViewer: row.memberId === "m0",
            }))}
            poolSatang={0}
            shortfallSatang={0}
            rowAction={(id) => `#member-${id}`}
          />
        </Members>
      </State>
      <State
        id="summary-paid-only"
        label="Pre-trip, nothing shared yet: amounts with no sign or word, and the no-shares help line"
      >
        <Members count={PAID_ONLY_ROWS.length}>
          <BalanceSummary rows={PAID_ONLY_ROWS} poolSatang={5_000_000} shortfallSatang={0} />
        </Members>
      </State>
      <State id="summary-null" label="all nulls: nothing recorded yet">
        <Members count={NULL_ROWS.length}>
          <BalanceSummary rows={NULL_ROWS} poolSatang={0} shortfallSatang={0} />
        </Members>
      </State>
      <State
        id="summary-shortfall"
        label="a Shortfall: the Balances add up to minus what is short"
      >
        <Members count={SHORT_ROWS.length}>
          <BalanceSummary
            rows={SHORT_ROWS}
            poolSatang={0}
            shortfallSatang={324_000}
          />
        </Members>
      </State>
    </>
  );
}
