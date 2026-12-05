import { maskBankAccount, type BankAccount, type MaskedBankAccount } from "./bank-account";
import { maskPromptPayId, type MaskedPromptPayId, type PromptPayId } from "./promptpay-id";

/**
 * A Receiving method (GLOSSARY, ADR 0008): how a Trip account or a Personal account takes money in.
 * PromptPay or a bank account, exactly one at a time.
 */
export const RECEIVING_METHOD_KINDS = ["promptpay", "bank"] as const;
export type ReceivingMethodKind = (typeof RECEIVING_METHOD_KINDS)[number];

export type ReceivingMethod = { kind: "promptpay"; id: PromptPayId } | { kind: "bank"; account: BankAccount };

/**
 * A Receiving method as it may leave the server by default: the last 4 digits, and for a bank account
 * the bank and a shortened name. Built only by maskReceivingMethod, from the branded masked forms.
 */
export type MaskedReceivingMethod =
  | { kind: "promptpay"; idKind: PromptPayId["kind"]; masked: MaskedPromptPayId; last4: string }
  | { kind: "bank"; account: MaskedBankAccount };

export function maskReceivingMethod(method: ReceivingMethod): MaskedReceivingMethod {
  if (method.kind === "bank") return { kind: "bank", account: maskBankAccount(method.account) };
  return { kind: "promptpay", idKind: method.id.kind, masked: maskPromptPayId(method.id), last4: method.id.value.slice(-4) };
}

/** The last 4 digits of either kind: all a 1:1 notice may carry of a number. */
export const last4Of = (masked: MaskedReceivingMethod): string => (masked.kind === "bank" ? masked.account.last4 : masked.last4);

/** "Same as on file": the opened values, whole. A different name on the same bank account is a change. */
export function sameReceivingMethod(a: ReceivingMethod, b: ReceivingMethod): boolean {
  if (a.kind === "promptpay") return b.kind === "promptpay" && a.id.value === b.id.value;
  return b.kind === "bank" && a.account.bankCode === b.account.bankCode && a.account.number === b.account.number && a.account.name === b.account.name;
}
