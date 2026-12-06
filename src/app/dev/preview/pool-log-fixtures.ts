// Sample Pool log data for the design system preview only (dev tool, never shipped as app data).
import type {
  ChangeEntry,
  CollectionPaymentEntry,
  PoolExpenseEntry,
  PoolLogCategoryRef,
  PoolLogCollectionRef,
  PoolLogEntry,
  PoolLogFilterOptions,
  PoolLogFilters,
  PoolLogMatch,
  PoolLogMemberRef,
  PoolLogRowEntry,
  PoolLogTotals,
  PoolOwedBox,
} from "@/app/(app)/trips/[tripId]/pool-log/_components/types";
import { bangkokDay } from "@/domain/thai-date";

export const POOL_MEMBERS: PoolLogMemberRef[] = [
  { memberId: "m1", displayName: "ต้น" },
  { memberId: "m2", displayName: "กาย" },
  { memberId: "m3", displayName: "นุ่น", isViewer: true },
  { memberId: "m4", displayName: "มิ้นท์" },
  { memberId: "m5", displayName: "บอม" },
  { memberId: "m6", displayName: "แพร" },
];
const [TON, GUY, NUN, MINT, BOM, PRAE] = POOL_MEMBERS as [
  PoolLogMemberRef,
  PoolLogMemberRef,
  PoolLogMemberRef,
  PoolLogMemberRef,
  PoolLogMemberRef,
  PoolLogMemberRef,
];

export const C1: PoolLogCollectionRef = { collectionId: "c1", collectionNumber: 1, name: "เก็บเงินรอบที่ 1" };
export const C2: PoolLogCollectionRef = { collectionId: "c2", collectionNumber: 2, name: "ค่าที่พักเกียวโต" };

const pay = (
  entryId: string,
  member: PoolLogMemberRef,
  collection: PoolLogCollectionRef,
  at: string,
  satang: number,
  extra: Partial<CollectionPaymentEntry> = {},
): CollectionPaymentEntry => ({
  kind: "collectionPayment",
  entryId,
  at,
  satang,
  member,
  collection,
  via: "slip",
  confirmedByName: "แพร",
  href: `/dev/preview#poollog`,
  ...extra,
});

/** Newest first, as the server sends them. */
export const POOL_ENTRIES: PoolLogEntry[] = [
  pay("e9", GUY, C2, "2027-02-20T11:05:00Z", 500_000, { via: "manual", method: "cash", confirmedByName: "แพร" }),
  pay("e8", NUN, C2, "2027-02-18T02:40:00Z", 500_000),
  pay("e7", TON, C2, "2027-02-18T01:12:00Z", 500_000),
  pay("e6", GUY, C1, "2027-01-16T03:00:00Z", 500_000, { via: "manual", method: "transfer", confirmedByName: "แพร" }),
  pay("e5", NUN, C1, "2027-01-15T07:32:00Z", 1_000_000),
  pay("e4", BOM, C1, "2027-01-05T09:20:00Z", 1_200_000),
  pay("e3", PRAE, C1, "2027-01-03T08:00:00Z", 1_000_000, { via: "manual", method: "cash", confirmedByName: "แพร" }),
  pay("e2", MINT, C1, "2027-01-03T05:10:00Z", 1_000_000),
  pay("e1", TON, C1, "2027-01-03T04:58:00Z", 1_000_000),
];

const sum = (entries: PoolLogEntry[]) => entries.reduce((n, e) => n + e.satang, 0);

export const POOL_TOTALS: PoolLogTotals = {
  inSatang: sum(POOL_ENTRIES),
  outSatang: 0,
  poolSatang: sum(POOL_ENTRIES),
  shortfallSatang: 0,
};

export const POOL_OPTIONS: PoolLogFilterOptions = {
  members: POOL_MEMBERS,
  collections: [C2, C1],
  days: [...new Set(POOL_ENTRIES.map((e) => bangkokDay(e.at)))],
};

// ---------- Stage 2 (SUC-20): Pool expenses join the log ----------

export const CATEGORIES: PoolLogCategoryRef[] = [
  { categoryId: "food", name: "อาหาร" },
  { categoryId: "stay", name: "ที่พัก" },
  { categoryId: "transport", name: "เดินทาง" },
  { categoryId: "shopping", name: "ช้อปปิ้ง" },
];
const [FOOD, STAY, TRANSPORT] = CATEGORIES as [PoolLogCategoryRef, PoolLogCategoryRef, PoolLogCategoryRef];

const spend = (
  entryId: string,
  title: string,
  category: PoolLogCategoryRef,
  at: string,
  satang: number,
  shareCount = 6,
  extra: Partial<PoolExpenseEntry> = {},
): PoolExpenseEntry => ({
  kind: "poolExpense",
  entryId,
  expenseId: entryId,
  at,
  satang,
  title,
  category,
  shareCount,
  isAdvance: false,
  href: "/dev/preview#expenses",
  ...extra,
});

/** SUC-63: a short Latin title beside "ขาดใบเสร็จ" must stay whole ("test", not "tes / t"); a long one wraps. */
export const RECEIPT_MISSING_ENTRIES: PoolLogEntry[] = [
  spend("r2", "test", FOOD, "2027-04-04T08:10:00Z", 15_000, 2, { isIncomplete: true }),
  spend("r1", "ค่าตั๋วรถไฟชินคันเซ็นไปเกียวโตไปกลับ", TRANSPORT, "2027-04-04T07:00:00Z", 2_840_000, 6, { isIncomplete: true }),
];

/** ui-v1 S12: the trip days (3–4 เม.ย.) over the Collection payments. Newest first. */
export const STAGE2_ENTRIES: PoolLogEntry[] = [
  spend("x4", "ราเมนอิจิรัน", FOOD, "2027-04-04T05:40:00Z", 594_000),
  spend("x3", "แท็กซี่ไปชิบูย่า", TRANSPORT, "2027-04-04T02:15:00Z", 384_000, 4, { isEdited: true }),
  spend("x2", "ค่าโรงแรมคืนแรก", STAY, "2027-04-03T09:00:00Z", 2_400_000),
  spend("x1", "รถไฟ Skyliner", TRANSPORT, "2027-04-03T01:30:00Z", 780_000),
  ...POOL_ENTRIES,
];

const inOf = (entries: PoolLogEntry[]) => sum(entries.filter((e) => e.kind === "collectionPayment"));
const outOf = (entries: PoolLogEntry[]) => sum(entries.filter((e) => e.kind === "poolExpense"));

export const STAGE2_TOTALS: PoolLogTotals = {
  inSatang: inOf(STAGE2_ENTRIES),
  outSatang: outOf(STAGE2_ENTRIES),
  poolSatang: Math.max(inOf(STAGE2_ENTRIES) - outOf(STAGE2_ENTRIES), 0),
  shortfallSatang: Math.max(outOf(STAGE2_ENTRIES) - inOf(STAGE2_ENTRIES), 0),
};

export const STAGE2_OPTIONS: PoolLogFilterOptions = {
  ...POOL_OPTIONS,
  days: [...new Set(STAGE2_ENTRIES.map((e) => bangkokDay(e.at)))],
  directions: ["in", "out"],
  categories: CATEGORIES.slice(0, 3),
};

/**
 * SUC-84 (ADR 0009): แพร, the Money holder, paid ฿6,000 and ฿1,000 with her own money. The deposit has no
 * Receipt, so its row says so; the taxi has one. Neither is money in or out, so no total moves.
 */
export const OWN_MONEY_ENTRIES: PoolLogRowEntry[] = [
  {
    kind: "ownMoneyCost",
    entryId: "o2",
    at: "2027-04-04T06:00:00Z",
    satang: 100_000,
    expenseId: "o2",
    title: "ค่าแท็กซี่ไปสนามบิน",
    category: TRANSPORT,
    shareCount: 6,
    payer: PRAE,
    hasNoReceipt: false,
    href: "/dev/preview#advances",
  },
  {
    kind: "ownMoneyCost",
    entryId: "o1",
    at: "2027-04-03T08:00:00Z",
    satang: 600_000,
    expenseId: "o1",
    title: "มัดจำที่พัก",
    category: STAY,
    shareCount: 6,
    payer: PRAE,
    hasNoReceipt: true,
    isEdited: true,
    href: "/dev/preview#advances",
  },
  ...STAGE2_ENTRIES,
];

/** What the Pool wallet owes แพร: both costs, one of them with no Receipt. */
export const OWN_MONEY_OWED: PoolOwedBox[] = [{ member: PRAE, satang: 700_000, costCount: 2, noReceiptCount: 1, isHolder: true }];

/** SUC-84, the Change history: added by its payer, then edited and deleted by someone else, who names the payer. */
export const OWN_MONEY_CHANGES: ChangeEntry[] = [
  {
    changeId: "oc3",
    at: "2027-04-04T10:00:00Z",
    actor: TON,
    action: "delete",
    subject: { kind: "ownMoneyCost", recordId: "o9", title: "ค่าอาหารเย็น", satang: 120_000, payer: PRAE },
    fields: [
      { field: "title", before: "ค่าอาหารเย็น" },
      { field: "amount", before: 120_000 },
    ],
  },
  {
    changeId: "oc2",
    at: "2027-04-04T09:00:00Z",
    actor: TON,
    action: "edit",
    subject: { kind: "ownMoneyCost", recordId: "o1", title: "มัดจำที่พัก", satang: 600_000, payer: PRAE },
    fields: [{ field: "title", before: "มัดจำโรงแรม", after: "มัดจำที่พัก" }],
  },
  {
    changeId: "oc1",
    at: "2027-04-03T08:00:00Z",
    actor: PRAE,
    action: "create",
    subject: { kind: "ownMoneyCost", recordId: "o1", title: "มัดจำโรงแรม", satang: 600_000 },
    fields: [
      { field: "title", after: "มัดจำโรงแรม" },
      { field: "amount", after: 600_000 },
    ],
  },
];

const has = (text: string, q: string) => text.normalize("NFC").toLowerCase().includes(q);

/** What the server does: in-memory filtering, NFC case-insensitive substring search (dev-lead's rule). */
export function filterPoolLog(
  filters: PoolLogFilters,
  source: PoolLogEntry[] = POOL_ENTRIES,
): { entries: PoolLogEntry[]; match: PoolLogMatch; total: number } {
  const q = filters.q?.normalize("NFC").toLowerCase();
  const all = source.filter((e) => {
    if (filters.date && bangkokDay(e.at) !== filters.date) return false;
    switch (e.kind) {
      case "collectionPayment":
        return (
          filters.dir !== "out" &&
          !filters.category &&
          (!filters.member || e.member.memberId === filters.member) &&
          (!filters.collection || e.collection.collectionId === filters.collection) &&
          (!q || has(e.member.displayName, q) || has(e.collection.name, q))
        );
      case "poolExpense":
        // A Member or Collection filter is about payments in this sample; dev decides the real rule.
        return (
          filters.dir !== "in" &&
          !filters.member &&
          !filters.collection &&
          (!filters.category || e.category.categoryId === filters.category) &&
          (!q || has(e.title, q) || has(e.category.name, q))
        );
    }
  });
  return {
    entries: all.slice(0, filters.limit ?? 30),
    match: { count: all.length, inSatang: inOf(all), outSatang: outOf(all) },
    total: all.length,
  };
}

export const CHANGES: ChangeEntry[] = [
  {
    changeId: "h7",
    at: "2027-02-20T11:05:00Z",
    actor: PRAE,
    action: "create",
    subject: { kind: "collectionPayment", recordId: "e9", member: GUY, collection: C2, via: "manual" },
    fields: [
      { field: "amount", after: 500_000 },
      { field: "method", after: "cash" },
      { field: "receivedDate", after: "2027-02-20" },
    ],
  },
  {
    changeId: "h6",
    at: "2027-02-18T02:40:00Z",
    actor: PRAE,
    action: "create",
    subject: { kind: "collectionPayment", recordId: "e8", member: NUN, collection: C2, via: "slip" },
    fields: [{ field: "amount", after: 500_000 }],
  },
  {
    changeId: "h5",
    at: "2027-02-10T13:30:00Z",
    actor: TON,
    action: "edit",
    subject: { kind: "collection", recordId: "c2", collection: C2 },
    fields: [
      { field: "amount", before: 400_000, after: 500_000 },
      { field: "memberAmount", member: BOM, before: 500_000, after: 0 },
      { field: "dueDate", before: "2027-03-01", after: "2027-03-15" },
      { field: "name", before: "ค่าที่พัก", after: "ค่าที่พักเกียวโต" },
    ],
  },
  {
    changeId: "h4",
    at: "2027-02-10T13:02:00Z",
    actor: TON,
    action: "delete",
    subject: {
      kind: "collection",
      recordId: "c3",
      collection: { collectionId: "c3", collectionNumber: 3, name: "เก็บเงินรอบที่ 3" },
    },
    fields: [
      { field: "amount", before: 300_000 },
      { field: "dueDate", before: "2027-03-01" },
    ],
    reason: "เปิดซ้ำกับรอบที่ 2 ใช้รอบที่ 2 อันเดียวพอ",
  },
  {
    changeId: "h3",
    at: "2027-02-08T04:00:00Z",
    actor: TON,
    action: "create",
    subject: { kind: "collection", recordId: "c2", collection: C2 },
    fields: [
      { field: "amount", after: 400_000 },
      { field: "dueDate", after: "2027-03-01" },
    ],
  },
  {
    changeId: "h2",
    at: "2027-01-15T07:32:00Z",
    actor: PRAE,
    action: "create",
    subject: { kind: "collectionPayment", recordId: "e5", member: NUN, collection: C1, via: "slip" },
    fields: [{ field: "amount", after: 1_000_000 }],
  },
  {
    changeId: "h1",
    at: "2026-12-20T09:00:00Z",
    actor: TON,
    action: "create",
    subject: { kind: "collection", recordId: "c1", collection: C1 },
    fields: [
      { field: "amount", after: 1_000_000 },
      { field: "dueDate", after: "2027-01-15" },
    ],
  },
];

/** Stage 2 Change history: Pool expenses created, edited (every new field) and deleted. Newest first. */
export const EXPENSE_CHANGES: ChangeEntry[] = [
  {
    changeId: "x-h4",
    at: "2027-04-04T12:10:00Z",
    actor: PRAE,
    action: "delete",
    subject: { kind: "poolExpense", recordId: "x5", title: "ขนมที่ดองกิ" },
    fields: [
      { field: "amount", before: 86_000 },
      { field: "title", before: "ขนมที่ดองกิ" },
      { field: "category", before: "อาหาร" },
      { field: "chargedTo", before: "all" },
    ],
    reason: "บันทึกซ้ำกับของบอม",
  },
  {
    changeId: "x-h3",
    at: "2027-04-04T09:30:00Z",
    actor: TON,
    action: "edit",
    subject: { kind: "poolExpense", recordId: "x3", title: "แท็กซี่ไปชิบูย่า" },
    fields: [
      { field: "amount", before: 348_000, after: 384_000 },
      { field: "title", before: "แท็กซี่", after: "แท็กซี่ไปชิบูย่า" },
      { field: "category", before: "อื่นๆ", after: "เดินทาง" },
      { field: "chargedTo", before: "all", after: ["นุ่น", "บอม", "กาย", "ต้น"] },
      { field: "spentOn", before: "2027-04-03", after: "2027-04-04" },
      { field: "note", after: "รวมทิปแล้ว" },
    ],
  },
  {
    changeId: "x-h2",
    at: "2027-04-04T05:40:00Z",
    actor: NUN,
    action: "create",
    subject: { kind: "poolExpense", recordId: "x4", title: "ราเมนอิจิรัน" },
    fields: [
      { field: "amount", after: 594_000 },
      { field: "category", after: "อาหาร" },
      { field: "chargedTo", after: "all" },
      { field: "spentOn", after: "2027-04-04" },
    ],
  },
  {
    changeId: "x-h1",
    at: "2027-04-04T02:15:00Z",
    actor: MINT,
    action: "create",
    subject: { kind: "poolExpense", recordId: "x3", title: "แท็กซี่ไปชิบูย่า" },
    fields: [
      { field: "amount", after: 348_000 },
      { field: "category", after: "อื่นๆ" },
      { field: "chargedTo", after: "all" },
    ],
  },
];
