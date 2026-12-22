// SUC-113 Trips without a pool, one screen at a time (dev only): the รายจ่าย tab for each budget, bill
// details, the Trip home in every phase, สมาชิก, a Balance and the settings rows. Server components, like
// the screens; the sheets and Create trip are in sheets.tsx.
import type { ReactNode } from "react";
import { TopBar } from "@/components/tp/top-bar";
import { format, getStrings } from "@/strings";
import { TripHome } from "@/app/(app)/trips/[tripId]/_components/trip-home";
import { TripTabs } from "@/app/(app)/trips/[tripId]/_components/trip-tabs";
import { homeProps } from "@/app/(app)/trips/[tripId]/_components/home-fixtures";
import type { TripHomeProps } from "@/app/(app)/trips/[tripId]/_components/types";
import { BalanceBreakdown } from "@/app/(app)/trips/[tripId]/balance/[memberId]/_components/balance-breakdown";
import { breakdownProps, sideExpensePaid, sideExpenseShare, sidePayment, SUMMARY_ROWS } from "@/app/(app)/trips/[tripId]/balance/[memberId]/_components/balance-fixtures";
import { BalanceSummary } from "@/app/(app)/trips/[tripId]/members/_components/balance-summary";
import { MoneySection } from "@/app/(app)/trips/[tripId]/settings/_components/money-section";
import { SettlementSection } from "@/app/(app)/trips/[tripId]/settlement/_components/settlement-section";
import { SideExpenseDetail } from "@/app/(app)/trips/[tripId]/side-expenses/_components/side-expense-detail";
import { SpendingScreen, type SpendingScreenProps } from "@/app/(app)/trips/[tripId]/side-expenses/_components/spending-screen";
import type { SideExpenseDetailData, SideExpenseRowData } from "@/app/(app)/trips/[tripId]/side-expenses/_components/types";
import { CATEGORIES, MEMBERS, NO_POOL as HERE } from "./fixtures";

const member = (name: string) => MEMBERS.find((m) => m.displayName === name)!;
const category = (id: string) => CATEGORIES.find((c) => c.categoryId === id)!;

const row = (id: string, extra: Partial<SideExpenseRowData>): SideExpenseRowData => ({
  sideExpenseId: id,
  title: "",
  satang: 0,
  spentOn: "2027-04-04",
  category: category("food"),
  paidBy: member("นุ่น"),
  shareCount: 4,
  forViewer: { role: "none" },
  isEdited: false,
  href: HERE,
  ...extra,
});

const ROWS: SideExpenseRowData[] = [
  row("b1", { title: "หมูกระทะริมปิง", satang: 128_000, forViewer: { role: "paid", owedBackSatang: 96_000 } }),
  row("b2", { title: "กาแฟนิมมาน", satang: 42_000, category: category("drinks"), paidBy: member("ต้น"), isTreat: true, forViewer: { role: "share", satang: 10_500 } }),
  row("b3", { title: "ของขวัญวันเกิดแพร", satang: 59_000, category: category("other"), shareCount: 1, isForPayerOnly: true, hidden: "amount" }),
  row("b4", { title: "รถแดงไปดอยสุเทพ", satang: 60_000, spentOn: "2027-04-03", category: category("transport"), paidBy: member("กาย"), forViewer: { role: "share", satang: 15_000 } }),
  row("b5", { title: "ค่าที่พัก 2 คืน", satang: 480_000, spentOn: "2027-04-03", category: category("stay"), paidBy: member("แพร"), forViewer: { role: "share", satang: 120_000 } }),
];
const HIDDEN_SATANG = 35_000;
const TOTAL = ROWS.reduce((sum, r) => sum + r.satang, HIDDEN_SATANG);
const DAYS = ["2027-04-03", "2027-04-04", "2027-04-05", "2027-04-06", "2027-04-07"];
const SHOWN = ROWS.filter((r) => !r.hidden);

const spending = (budget: SpendingScreenProps["spending"]["budget"]): SpendingScreenProps["spending"] => ({
  totalSatang: TOTAL,
  budget,
  charts: {
    categories: CATEGORIES.map((c) => ({ categoryId: c.categoryId, name: c.name, satang: SHOWN.filter((r) => r.category === c).reduce((sum, r) => sum + r.satang, 0) })).filter((c) => c.satang > 0),
    days: DAYS.map((date) => ({ date, satang: SHOWN.filter((r) => r.spentOn === date).reduce((sum, r) => sum + r.satang, 0) })),
    beforeTripSatang: 0,
    personalSatang: 59_000 + HIDDEN_SATANG,
  },
});
const TRIP_BUDGET = { type: "trip", satang: 1_200_000, spentSatang: TOTAL } as const;
const SPLIT_BUDGET: SpendingScreenProps["spending"]["budget"] = {
  type: "split",
  satang: 1_000_000,
  spentSatang: TOTAL,
  members: [
    { member: member("ต้น"), satang: 200_000, spentSatang: 177_500 },
    { member: member("นุ่น"), satang: 300_000, spentSatang: 236_500 },
    { member: member("กาย"), satang: 200_000, spentSatang: 212_500 },
    { member: member("แพร"), satang: 300_000, spentSatang: 177_500 },
  ],
  personalSatang: 0,
};

const tab = (props: Partial<SpendingScreenProps> & Pick<SpendingScreenProps, "spending">) => (
  <>
    <SpendingScreen rows={ROWS} hiddenBills={[{ satang: HIDDEN_SATANG, owner: null }]} view="bills" today="2027-04-04" basePath={HERE} backHref={HERE} addHref={HERE} remember={false} {...props} />
    <TripTabs tripId="t1" current="pool" phase={props.closed ? "closed" : "trip"} isNoPool />
  </>
);

const detail = (extra: Partial<SideExpenseDetailData>): SideExpenseDetailData => ({
  sideExpenseId: "b1",
  title: "หมูกระทะริมปิง",
  satang: 128_000,
  spentOn: "2027-04-04",
  category: category("food"),
  paidBy: member("นุ่น"),
  recordedAt: "2027-04-04T12:10:00Z",
  isEdited: false,
  shares: MEMBERS.map((m) => ({ member: m, satang: 32_000 })),
  ...extra,
});

const billDetail = (bill: Partial<SideExpenseDetailData>, mine = true) => (
  <SideExpenseDetail sideExpense={detail(bill)} manage={mine ? { editHref: HERE, deleteHref: HERE } : undefined} backHref={HERE} isNoPool />
);

const NO_POOL_WALLET = { walletSatang: 0, collectedSatang: 0, targetSatang: 0, spentSatang: 0, shortfallSatang: 0 };
const TRIP = { ...homeProps().trip, name: "เชียงใหม่ 5 วัน", destination: "เชียงใหม่", memberCount: 4, look: { code: "CNX", theme: "tomato", sticker: "airplane" } } as TripHomeProps["trip"];
const CREATOR = { memberId: "m2", displayName: "นุ่น", isCreator: true, isMoneyHolder: false, canCreateCollection: false };

const home = ({ bills = ROWS, budget = null, ...extra }: { bills?: SideExpenseRowData[]; budget?: SpendingScreenProps["spending"]["budget"] } & Partial<TripHomeProps>) => (
  <TripHome
    {...homeProps({
      trip: TRIP,
      pool: NO_POOL_WALLET,
      collections: [],
      viewer: extra.phaseInfo?.phase === "settling" ? { ...CREATOR, isCreator: false } : CREATOR,
      noPool: { spending: { totalSatang: bills.length > 0 ? TOTAL : 0, budget }, bills: bills.slice(0, 3), spendingHref: HERE, ownBudgetHref: budget?.type === "private" ? HERE : undefined },
      ...extra,
    })}
  />
);

const ITEMS = [
  sideExpensePaid("i1", "2027-04-04T12:10:00Z", "หมูกระทะริมปิง", 128_000, 4),
  sidePayment("received", "i2", "2027-04-04T13:00:00Z", 32_000, "กาย", 1),
  sideExpenseShare("i3", "2027-04-03T10:00:00Z", "ค่าที่พัก 2 คืน", 480_000, 4, "แพร"),
  sideExpenseShare("i4", "2027-04-03T04:00:00Z", "รถแดงไปดอยสุเทพ", 60_000, 4, "กาย"),
];

const BALANCES = SUMMARY_ROWS.slice(0, 4).map((r, i) => ({ ...r, isMoneyHolder: false, isPendingMoneyHolder: false, balanceSatang: [31_500, -71_000, -64_500, 104_000][i]!, hasShares: true, href: HERE }));

const DURING = { phase: "trip", day: 2, days: 5 } as const;
const OWES = { satang: -71_000, hasShares: true };
const PRIVATE = { type: "private", satang: 300_000, spentSatang: 236_500 } as const;
const NOTHING: SpendingScreenProps["spending"] = { totalSatang: 0, budget: null, charts: { categories: [], days: [], beforeTripSatang: 0, personalSatang: 0 } };

const settings = (rows: ReactNode) => (
  <>
    <TopBar title={getStrings().trip.settings.title} backHref={HERE} />
    {rows}
  </>
);

/** `?screen=<id>`: what it shows, and the screen as its page renders it. */
export const SCREENS: Record<string, { label: string; render: () => ReactNode }> = {
  bills: { label: "รายจ่าย, no budget: bills by day; someone's hidden bill shows only its amount", render: () => tab({ spending: spending(null) }) },
  "bills-trip": { label: "รายจ่าย, one budget for the Trip", render: () => tab({ spending: spending(TRIP_BUDGET) }) },
  "bills-split": {
    label: "รายจ่าย, split budget: the viewer's own part on top, a hidden bill says whose it is",
    render: () => tab({ spending: spending(SPLIT_BUDGET), hiddenBills: [{ satang: HIDDEN_SATANG, owner: member("กาย") }] }),
  },
  "bills-private": { label: "รายจ่าย, private budget: only the viewer's own", render: () => tab({ spending: spending(PRIVATE), ownBudgetHref: HERE }) },
  "bills-private-none": { label: "รายจ่าย, private budget not set yet", render: () => tab({ spending: spending({ ...PRIVATE, satang: null }), ownBudgetHref: HERE }) },
  "bills-over": { label: "รายจ่าย, over the budget: said, nothing is blocked", render: () => tab({ spending: spending({ ...TRIP_BUDGET, satang: 700_000 }) }) },
  "bills-empty": { label: "รายจ่าย, nothing logged yet", render: () => tab({ rows: [], hiddenBills: [], spending: NOTHING }) },
  "bills-closed": { label: "รายจ่าย, Closed: read-only", render: () => tab({ closed: true, addHref: undefined, spending: spending(TRIP_BUDGET) }) },
  chart: { label: "the chart: hidden bills in one row of their own", render: () => tab({ view: "chart", spending: spending(TRIP_BUDGET) }) },
  "chart-split": { label: "the chart on a split budget: every Member's part", render: () => tab({ view: "chart", spending: spending(SPLIT_BUDGET) }) },
  detail: { label: "a bill others pay back", render: () => billDetail({}) },
  "detail-treat": {
    label: "a treat, someone else's",
    render: () =>
      billDetail({ title: "กาแฟนิมมาน", satang: 42_000, category: category("drinks"), paidBy: member("ต้น"), isTreat: true, shares: MEMBERS.map((m) => ({ member: m, satang: 10_500 })) }, false),
  },
  "detail-own": {
    label: "a bill only for its payer",
    render: () => billDetail({ title: "ตั๋วพิพิธภัณฑ์", satang: 15_000, category: category("activities"), isForPayerOnly: true, shares: [{ member: member("นุ่น"), satang: 15_000 }] }),
  },
  "detail-hidden": {
    label: "a hidden bill, its payer's own view",
    render: () => billDetail({ title: "ของขวัญวันเกิดแพร", satang: 59_000, category: category("other"), isForPayerOnly: true, hidden: "amount", shares: [{ member: member("นุ่น"), satang: 59_000 }] }),
  },
  "home-new": { label: "Trip home before the Trip, nothing logged yet", render: () => home({ bills: [] }) },
  "home-trip": { label: "Trip home during the Trip, a budget for the Trip", render: () => home({ phaseInfo: DURING, budget: TRIP_BUDGET, balance: OWES }) },
  "home-private": { label: "Trip home during the Trip, a private budget", render: () => home({ phaseInfo: DURING, budget: PRIVATE, balance: OWES }) },
  "home-settling": {
    label: "Trip home settling, before the Settlement starts",
    render: () =>
      home({ phaseInfo: { phase: "settling" }, budget: TRIP_BUDGET, balance: OWES, settlementSlot: <SettlementSection started={false} canStart={false} starterNames={["ต้น"]} isNoPool /> }),
  },
  "home-closed": { label: "Trip home, Closed", render: () => home({ phaseInfo: { phase: "closed", closedOn: "2027-04-12" }, budget: TRIP_BUDGET, closedSettlement: { href: HERE, received: 3, total: 3 } }) },
  members: {
    label: "สมาชิก: Balances with no Pool wallet line",
    render: () => (
      <>
        <TopBar title={format(getStrings().members.list.title, { count: 4 })} backHref={HERE} />
        <BalanceSummary rows={BALANCES} poolSatang={0} shortfallSatang={0} isNoPool />
        <TripTabs tripId="t1" current="members" phase="trip" isNoPool />
      </>
    ),
  },
  balance: {
    label: "a Balance: treats left out, paid and share in the words of this Trip",
    render: () => <BalanceBreakdown {...breakdownProps({ items: ITEMS, isNoPool: true, hrefs: { back: HERE, poolLog: HERE } })} />,
  },
  settings: {
    label: "Trip settings, the money section",
    render: () => settings(<MoneySection mode="log" budget={{ type: "split", satang: 1_000_000 }} modeHref={HERE} budgetHref={HERE} />),
  },
  "settings-pool": {
    label: "Trip settings on a pool Trip with no Pool money yet: the pool can still be turned off",
    render: () => settings(<MoneySection mode="pool" budget={null} modeHref={HERE} />),
  },
};
