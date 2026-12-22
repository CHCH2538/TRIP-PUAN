import "server-only";
import { z } from "zod";
import { BUDGET_TYPES, MONEY_MODES, type BudgetType } from "@/domain/no-pool";
import type { Satang } from "@/domain/money";
import { bahtAmount } from "./fields";

/**
 * What a form sends about a Trip's money (SUC-113, ADR 0014): with a pool ("pool"), or without one and how
 * its bills start; and its budget. Create Trip and Trip settings share it.
 */

export const moneyChoice = z.enum(["pool", ...MONEY_MODES]);

/**
 * "none", or a type with its amount in baht. "trip" and "split": the whole Trip's, required. "private": the
 * sender's own, optional, since everyone sets theirs. The amount's problems come back under `amount`.
 */
export const budgetFields = z
  .object({ type: z.enum(["none", ...BUDGET_TYPES]), amount: z.string().max(40).default("") })
  .transform((sent, ctx): { type: BudgetType | null; amountSatang: Satang | null } => {
    if (sent.type === "none") return { type: null, amountSatang: null };
    if (sent.type === "private" && !sent.amount.trim()) return { type: "private", amountSatang: null };
    const amount = bahtAmount.safeParse(sent.amount);
    if (!amount.success) {
      const code = (amount.error.issues[0] as { params?: { code?: string } } | undefined)?.params?.code ?? "invalid";
      ctx.addIssue({ code: "custom", path: ["amount"], message: code, params: { code } });
      return z.NEVER;
    }
    return { type: sent.type, amountSatang: amount.data };
  });

export type BudgetInput = z.output<typeof budgetFields>;
export const NO_BUDGET: BudgetInput = { type: null, amountSatang: null };
