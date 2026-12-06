import "server-only";
import { z } from "zod";
import { maskReceivingMethod, type ReceivingMethod } from "@/domain/receiving-method";
import { InvalidInputError, type MutationContext } from "./mutation";
import { receivingMethodFields, receivingMethodOf } from "./receiving-method";

/**
 * Choosing a Trip account (SUC-86, GLOSSARY, ADR 0008 sections 1 and 5): what a form sends, and the one
 * place that turns the choice into the account to store on the Trip. Create Trip, accepting the Money
 * holder role and replacing the Trip account all come through here.
 *
 * - "personal": a copy of the signed-in person's own Personal account. The request carries only the
 *   choice: any account field sent with it is refused, never used. The server reads the Personal account
 *   and the caller encrypts it again under the Trip's own columns. After that the two are separate.
 * - "separate": an account entered for this Trip, validated as any Receiving method (receiving-method.ts).
 * - "later" (Create Trip only): no Trip account yet. The Trip creator holds the Money holder role until
 *   another Member accepts it; no Collection can start meanwhile.
 */

export const TRIP_ACCOUNT_SOURCES = ["personal", "separate"] as const;

/** `tripAccount` absent means a separate account, as every form before SUC-86 sends. */
export const tripAccountFields = {
  tripAccount: z.enum(TRIP_ACCOUNT_SOURCES).optional(),
  ...receivingMethodFields,
};

/** Create Trip's: the same, and "later". */
export const newTripAccountFields = {
  ...tripAccountFields,
  tripAccount: z.enum([...TRIP_ACCOUNT_SOURCES, "later"]).optional(),
};

export type TripAccountChoice = { source: "personal" } | { source: "separate"; method: ReceivingMethod };
export type NewTripAccountChoice = TripAccountChoice | { source: "later" };

type AccountFieldsSent = { [Key in keyof typeof receivingMethodFields]?: string | undefined };
type Sent = AccountFieldsSent & { tripAccount?: (typeof TRIP_ACCOUNT_SOURCES)[number] | undefined };
type NewTripSent = AccountFieldsSent & { tripAccount?: (typeof TRIP_ACCOUNT_SOURCES)[number] | "later" | undefined };

const ACCOUNT_FIELDS = Object.keys(receivingMethodFields) as (keyof typeof receivingMethodFields)[];

/** True when the request carries anything of an account: with "personal" or "later" it must carry none. */
const carriesAnAccount = (sent: AccountFieldsSent) => ACCOUNT_FIELDS.some((key) => (sent[key]?.trim() ?? "") !== "");

/**
 * The choice from what Create Trip sent, or issues: `tripAccount` / `both` when "personal" or "later"
 * came with an account field (refused, never guessed), else receivingMethodOf's for a separate account.
 */
export function newTripAccountChoiceOf(sent: NewTripSent, ctx: z.RefinementCtx): NewTripAccountChoice {
  const source = sent.tripAccount ?? "separate";
  if (source === "separate") return { source, method: receivingMethodOf(sent as Parameters<typeof receivingMethodOf>[0], ctx) };
  if (carriesAnAccount(sent)) {
    ctx.addIssue({ code: "custom", path: ["tripAccount"], params: { code: "both" } });
    return z.NEVER;
  }
  return { source };
}

/** The choice from what an accept or a replace sent: as newTripAccountChoiceOf, with no "later". */
export function tripAccountChoiceOf(sent: Sent, ctx: z.RefinementCtx): TripAccountChoice {
  return newTripAccountChoiceOf(sent, ctx) as TripAccountChoice;
}

/**
 * The account a choice stands for, opened, for the caller to encrypt under the Trip's columns. For
 * "personal" it is read here, on the server, and always the signed-in person's own: nothing in the
 * request names whose it is. `tripAccount` / `no_personal` when they have none in use.
 */
export async function tripAccountOfChoice(ctx: Pick<MutationContext, "actor" | "db">, choice: TripAccountChoice, mutation: string): Promise<ReceivingMethod> {
  if (choice.source === "separate") return choice.method;
  // Loaded when asked for: account-promptpay.ts sits above trips.ts in the import graph (it reads
  // Settlements), so a static import here would make createTrip's module depend on its own importers.
  const { personalAccountToCopy } = await import("./account-promptpay");
  const method = ctx.actor ? await personalAccountToCopy(ctx.db, ctx.actor.userId) : null;
  if (!method) throw new InvalidInputError(mutation, [{ path: "tripAccount", code: "no_personal" }]);
  return method;
}

/**
 * A Trip account as Change history keeps it: masked only (ADR 0008 section 8). A PromptPay ID as before
 * SUC-86 ("xxx-xxx-5678"); a bank account as its bank code and last 4 digits ("bank:004 xxxx-7890"),
 * never the account name.
 */
export function maskedTripAccount(method: ReceivingMethod): string {
  const masked = maskReceivingMethod(method);
  return masked.kind === "bank" ? `bank:${masked.account.bankCode} xxxx-${masked.account.last4}` : masked.masked;
}
