// Sample Trip home data for tests and /dev/preview only (ui-v1's Tokyo Trip). Never imported by the page.
import type { HomeCollection, HomeCollectionViewer, HomePool, TripHomeProps, WhoPaidMember } from "./types";

export const NAMES = ["ต้น", "กาย", "นุ่น", "มิ้นท์", "บอม", "แพร"] as const;
const VIEWER = "นุ่น";

export function whoPaid(paid: readonly string[], names: readonly string[] = NAMES, waiting: readonly string[] = []): WhoPaidMember[] {
  return names.map((displayName, i) => ({
    memberId: `m${i}`,
    displayName,
    status: paid.includes(displayName) ? "paid" : waiting.includes(displayName) ? "waiting" : "unpaid",
    isViewer: displayName === VIEWER,
  }));
}

export function collection(
  n: number,
  viewer: Partial<HomeCollectionViewer> = {},
  extra: Partial<HomeCollection> = {},
): HomeCollection {
  return {
    collectionId: `c${n}`,
    collectionNumber: n,
    name: `เก็บเงินรอบที่ ${n}`,
    dueDate: n === 1 ? "2027-01-15" : n === 2 ? "2027-03-01" : "2027-03-20",
    isOverdue: false,
    isEarly: n > 1,
    paidCount: 4,
    memberCount: 6,
    viewer: { status: "unpaid", owedSatang: 1_000_000, paidSatang: 0, remainingSatang: 1_000_000, ...viewer },
    members: whoPaid(["ต้น", "มิ้นท์", "บอม", "แพร"]),
    detailHref: `/trips/t1/collections/c${n}`,
    payHref: `/trips/t1/collections/c${n}/pay`,
    slipHref: `/trips/t1/collections/c${n}/slip`,
    ...extra,
  };
}

export const POOL_PRE: HomePool = {
  walletSatang: 4_000_000,
  collectedSatang: 4_000_000,
  targetSatang: 6_000_000,
  spentSatang: 0,
  shortfallSatang: 0,
};

/** S06a "You owe": Collection 1 due, Collection 2 payable early. */
export function homeProps(extra: Partial<TripHomeProps> = {}): TripHomeProps {
  return {
    trip: {
      tripId: "t1",
      name: "โตเกียว 5 วัน",
      destination: "โตเกียว",
      startDate: "2027-04-03",
      endDate: "2027-04-07",
      look: { code: "HND", theme: "tomato", sticker: "tokyo_tower" },
      memberCount: 6,
    },
    phaseInfo: { phase: "pre-trip", daysToStart: 120 },
    viewer: { memberId: "m2", displayName: VIEWER, isCreator: false, isMoneyHolder: false, canCreateCollection: false },
    moneyHolderName: "แพร",
    pool: POOL_PRE,
    collections: [collection(1), collection(2, { owedSatang: 500_000, remainingSatang: 500_000 }, { paidCount: 2, members: whoPaid(["ต้น", "แพร"]) })],
    balance: null,
    hrefs: {
      trips: "/",
      settings: "/trips/t1/settings",
      members: "/trips/t1/members",
      balance: "/trips/t1/balance/m2",
      poolLog: "/trips/t1/pool-log",
      newCollection: "/trips/t1/collections/new",
      invite: "/trips/t1/invite",
      addExpense: "/trips/t1?add=1",
    },
    ...extra,
  };
}
