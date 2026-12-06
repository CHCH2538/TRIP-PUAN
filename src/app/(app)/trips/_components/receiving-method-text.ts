import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import type { Strings } from "@/strings";
import { format } from "@/strings/format";

/**
 * A Receiving method on file in a few words, from its masked form only: "กสิกรไทย ···· 7890" for a bank
 * account, "···· 5432" for a PromptPay (SUC-87, designer 12271). For a sentence or a row that names an
 * account; a screen that shows a PromptPay by itself keeps its own masked form ("xxx-xxx-5432").
 */
export function receivingMethodText(method: MaskedReceivingMethod, strings: Pick<Strings, "banks" | "myPromptPay">): string {
  const t = strings.myPromptPay.method;
  return method.kind === "bank"
    ? format(t.bankSaved, { bank: strings.banks[method.account.bankCode], last4: method.account.last4 })
    : format(t.promptPaySaved, { last4: method.last4 });
}

/**
 * A Trip account or Personal account as a row or a choice names it (SUC-86, designer 12288 and 12326): the
 * method, then the masked account. "พร้อมเพย์ ···· 5678", or the bank and the last 4 digits. Masked form only.
 */
export function accountRowText(method: MaskedReceivingMethod, strings: Pick<Strings, "banks" | "myPromptPay" | "createTrip">): string {
  return method.kind === "bank" ? receivingMethodText(method, strings) : format(strings.createTrip.money.account.personalPromptPay, { last4: method.last4 });
}
