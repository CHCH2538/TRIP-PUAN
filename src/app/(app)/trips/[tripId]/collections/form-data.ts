import type { ActionResult } from "@/lib/action-result";

/**
 * FormData from the Collections forms → mutation input, and the mutation's issue paths → the form's
 * field names. Plain text only: the data layer parses every amount (parseBaht) and date again.
 */

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

/** S07: `amount.<memberId>` fields become `amounts: { <memberId>: text }`. */
export function newCollectionInput(tripId: string, formData: FormData) {
  const amounts: Record<string, string> = {};
  for (const [key, value] of formData) {
    if (key.startsWith("amount.") && typeof value === "string") amounts[key.slice("amount.".length)] = value;
  }
  return { tripId, name: text(formData, "name"), amount: text(formData, "amount"), dueDate: text(formData, "dueDate"), amounts };
}

/** S07 "ทุกสัปดาห์" / "ทุกเดือน" (ADR 0012, SUC-111): `repeat=weekly|monthly` sends the plan's two stops as well. */
export const repeatOf = (formData: FormData): "weekly" | "monthly" | null => {
  const repeat = text(formData, "repeat");
  return repeat === "weekly" || repeat === "monthly" ? repeat : null;
};
export const isMonthly = (formData: FormData) => repeatOf(formData) !== null;

/** ADR 0012: the New Collection fields, plus how often, the last date and the target per Member (both may be empty). */
export function monthlyCollectionInput(tripId: string, formData: FormData) {
  return {
    ...newCollectionInput(tripId, formData),
    cadence: repeatOf(formData) ?? "monthly",
    untilDate: text(formData, "untilDate"),
    target: text(formData, "target"),
  };
}

/** S07: the mutation reports a Member's amount as `amounts.<memberId>`; the form calls it `amount.<memberId>`. */
export function toNewCollectionResult(result: ActionResult<unknown>): ActionResult {
  if (result.ok) return { ok: true, data: undefined };
  if (result.error !== "invalid") return result;
  return { ...result, issues: result.issues.map((i) => ({ ...i, path: i.path.replace(/^amounts\./, "amount.") })) };
}

/** S08 record. The method is sent only when one was picked; the one-time key when the form has one. */
export function recordPaymentInput(tripId: string, collectionId: string, formData: FormData) {
  const requestKey = text(formData, "requestKey");
  return {
    tripId,
    collectionId,
    memberId: text(formData, "memberId"),
    amount: text(formData, "amount"),
    receivedDate: text(formData, "receivedDate"),
    method: text(formData, "method"),
    note: text(formData, "note"),
    ...(requestKey && { requestKey }),
  };
}

/** S08 edit: name (empty means the default name) and due date. */
export function editCollectionInput(tripId: string, collectionId: string, formData: FormData) {
  return { tripId, collectionId, name: text(formData, "name"), dueDate: text(formData, "dueDate") };
}
