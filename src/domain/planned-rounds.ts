import type { Satang } from "./money";
import { MAX_OPEN_PLANS, monthlyCollections, type MonthlyPlanProblem, type PlanCadence } from "./monthly-collections";

/**
 * SUC-111 (ADR 0013): the rounds planned on the Create trip money step. Each round is one Collection, or a
 * plan that repeats weekly or monthly until a last date or a target per person (ADR 0012's rules, the same
 * function S07 uses). Pure: the browser previews with it and the server saves what it returns.
 */

export type RoundRepeat = "once" | PlanCadence;

export type PlannedRound = {
  repeat: RoundRepeat;
  amountSatang: Satang;
  dueDate: string;
  /** Repeating rounds only. Null: no last date. */
  untilDate: string | null;
  /** Repeating rounds only. Null: no target. */
  targetSatang: Satang | null;
};

/** One Collection to save, in order. `plan` is set for a repeating round: its place and its size. */
export type PlannedCollection = {
  dueDate: string;
  amountSatang: Satang;
  /** The round it came from, by position. */
  round: number;
  plan: { cadence: PlanCadence; index: number; count: number } | null;
};

/** Why a round can't be saved, on its stop fields. */
export type RoundProblem = { round: number } & (MonthlyPlanProblem | { path: "stop"; code: "too_many_plans" | "too_big" });

/**
 * Creating a Trip is one transaction of at most 100 operations (Appwrite): 5 for the Trip itself (Trip,
 * Member, Pool wallet, Change history, Invite) and 2 for each Collection (its row and its Change history).
 */
export const MAX_CREATE_TRIP_COLLECTIONS = 47;

/**
 * Every Collection the rounds make, in round order. Refused, never cut short: a plan that can't be made
 * (ADR 0012), a fourth repeating round (MAX_OPEN_PLANS), or more Collections than one save holds (`too_big`,
 * on the last round that repeats, since only a repeating round can grow that much).
 */
export function plannedCollections(rounds: readonly PlannedRound[]): { ok: true; collections: PlannedCollection[] } | { ok: false; problems: RoundProblem[] } {
  const problems: RoundProblem[] = [];
  const collections: PlannedCollection[] = [];
  let plans = 0;
  let lastRepeating = -1;
  rounds.forEach((round, index) => {
    if (round.repeat === "once") {
      collections.push({ dueDate: round.dueDate, amountSatang: round.amountSatang, round: index, plan: null });
      return;
    }
    lastRepeating = index;
    plans += 1;
    if (plans > MAX_OPEN_PLANS) {
      problems.push({ round: index, path: "stop", code: "too_many_plans" });
      return;
    }
    const plan = monthlyCollections({
      cadence: round.repeat,
      firstDueDate: round.dueDate,
      amountSatang: round.amountSatang,
      untilDate: round.untilDate,
      targetSatang: round.targetSatang,
    });
    if (!plan.ok) {
      problems.push({ round: index, ...plan.problem });
      return;
    }
    const count = plan.collections.length;
    plan.collections.forEach((c, i) => collections.push({ ...c, round: index, plan: { cadence: round.repeat as PlanCadence, index: i, count } }));
  });
  if (problems.length === 0 && collections.length > MAX_CREATE_TRIP_COLLECTIONS) {
    problems.push({ round: lastRepeating >= 0 ? lastRepeating : rounds.length - 1, path: "stop", code: "too_big" });
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, collections };
}
