import { assertSatang, type Satang } from "./money";
import { isCalendarDate } from "./trip-phase";

/**
 * Repeating Collections (ADR 0012, weekly added by SUC-111 / ADR 0013): the Trip creator or Money holder
 * asks every Member for the same amount every week or on the same day of each month, until a last date,
 * a target per Member, or both (whichever comes first). Pure: this works out the plan; the data layer
 * saves it as ordinary Collections, one per week or month, sharing one planId.
 */

/** How often a plan asks. */
export type PlanCadence = "weekly" | "monthly";

/** The most Collections one plan makes: two years of months, or 24 weeks. */
export const MAX_MONTHLY_COLLECTIONS = 24;

/** Plans with a round still ahead that one Trip may have at once (SUC-109 security review M3: reminder pushes). */
export const MAX_OPEN_PLANS = 3;

export type MonthlyPlanInput = {
  /** Every week or every month. Left out: every month (SUC-109 plans). */
  cadence?: PlanCadence;
  /** The first due date, YYYY-MM-DD. Its day of the month (or of the week) is the plan's day. */
  firstDueDate: string;
  /** What each Member pays each month. */
  amountSatang: Satang;
  /** No Collection falls due after this day (YYYY-MM-DD). Null: no last date. */
  untilDate: string | null;
  /** Stop once a Member has been asked for this much in all. Null: no target. */
  targetSatang: Satang | null;
};

export type MonthlyCollection = { dueDate: string; amountSatang: Satang };

/** Why a plan can't be made: the code the form shows, on the field it belongs to. */
export type MonthlyPlanProblem =
  | { path: "stop"; code: "required" }
  | { path: "untilDate"; code: "before_first" }
  | { path: "stop"; code: "too_many" };

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * The due date `offset` months after `firstDueDate`, on the same day. A day the month doesn't have
 * becomes its last day (the 31st → 28 or 29 Feb, 30 Apr), and the next month goes back to the 31st.
 */
export function monthlyDueDate(firstDueDate: string, offset: number): string {
  const [year, month, day] = firstDueDate.split("-").map(Number) as [number, number, number];
  const index = year * 12 + (month - 1) + offset;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  const d = Math.min(day, daysInMonth(y, m));
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** The due date `offset` weeks after `firstDueDate`. */
export function weeklyDueDate(firstDueDate: string, offset: number): string {
  const [year, month, day] = firstDueDate.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + offset * 7)).toISOString().slice(0, 10);
}

/** The due date `offset` steps after `firstDueDate` for this cadence. */
export const planDueDate = (cadence: PlanCadence, firstDueDate: string, offset: number) =>
  cadence === "weekly" ? weeklyDueDate(firstDueDate, offset) : monthlyDueDate(firstDueDate, offset);

const dayNumber = (date: string) => {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, day) / 86_400_000;
};

/**
 * Whether a saved plan is weekly or monthly, from its Collections' due dates: no column says so.
 * Two due dates 7 days apart make it weekly; a monthly plan's are always 28 days apart or more.
 * One Collection alone (the rest paid off or the plan stopped) can't tell, so it reads as monthly.
 */
export function planCadence(dueDates: readonly string[]): PlanCadence {
  const days = [...new Set(dueDates)].map(dayNumber).sort((a, b) => a - b);
  for (let i = 1; i < days.length; i += 1) if (days[i]! - days[i - 1]! < 28) return "weekly";
  return "monthly";
}

/**
 * Every Collection the plan makes, in order. Each month asks for `amountSatang`, except the last one under
 * a target, which asks only for what is left, so the plan adds up to the target exactly. With a last date
 * too, whichever stop comes first ends the plan. A plan longer than MAX_MONTHLY_COLLECTIONS is refused
 * (`too_many`), never cut short, so nobody is told a target that the plan doesn't reach.
 */
export function monthlyCollections(input: MonthlyPlanInput): { ok: true; collections: MonthlyCollection[] } | { ok: false; problem: MonthlyPlanProblem } {
  const { firstDueDate, amountSatang, untilDate, targetSatang } = input;
  const cadence = input.cadence ?? "monthly";
  assertSatang(amountSatang);
  if (amountSatang < 1) throw new RangeError("A monthly amount is more than 0");
  if (!isCalendarDate(firstDueDate)) throw new RangeError("The first due date is a calendar day");
  if (untilDate !== null && !isCalendarDate(untilDate)) throw new RangeError("The last date is a calendar day");
  if (targetSatang !== null) {
    assertSatang(targetSatang);
    if (targetSatang < 1) throw new RangeError("A target is more than 0");
  }

  if (untilDate === null && targetSatang === null) return { ok: false, problem: { path: "stop", code: "required" } };
  if (untilDate !== null && untilDate < firstDueDate) return { ok: false, problem: { path: "untilDate", code: "before_first" } };

  const collections: MonthlyCollection[] = [];
  let askedSatang = 0;
  for (let offset = 0; ; offset += 1) {
    if (targetSatang !== null && askedSatang >= targetSatang) break;
    const dueDate = planDueDate(cadence, firstDueDate, offset);
    if (untilDate !== null && dueDate > untilDate) break;
    if (collections.length === MAX_MONTHLY_COLLECTIONS) return { ok: false, problem: { path: "stop", code: "too_many" } };
    const satang = targetSatang === null ? amountSatang : Math.min(amountSatang, targetSatang - askedSatang);
    collections.push({ dueDate, amountSatang: satang });
    askedSatang += satang;
  }
  return { ok: true, collections };
}
