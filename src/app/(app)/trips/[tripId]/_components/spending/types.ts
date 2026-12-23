import type { Satang } from "@/domain/money";

/** One category's approved Pool expenses. Rows at ฿0 are dropped. */
export type SpendingCategory = {
  categoryId: string;
  /** Default categories in Thai from strings (expenses.categories), added ones as the Trip creator named them. */
  name: string;
  satang: Satang;
  /** The Pool log filtered to this category: `pool-log?category=<categoryId>`. A no-pool Trip has no such list: a plain row. */
  href?: string;
  /** SUC-113: every hidden bill in one row, whatever they were for. Always the last row, never folded away. */
  isPersonal?: true;
};

/** One Trip day's approved Pool expenses, by the expense's own date (Bangkok). */
export type SpendingDay = {
  /** "YYYY-MM-DD". */
  date: string;
  satang: Satang;
};

export type SpendingData = {
  /** Every category with spending, in the Trip's category order (the chart sorts by amount). */
  categories: SpendingCategory[];
  /** Every Trip day from start to end, in order, days at ฿0 included. Days after `today` show "ยังไม่ถึง". */
  days: SpendingDay[];
  /** Bangkok today, "YYYY-MM-DD", from the server. */
  today: string;
  /** Approved Pool expenses dated before the first Trip day (a hotel paid ahead). Counted in the total, not drawn. */
  beforeTripSatang?: Satang;
};
