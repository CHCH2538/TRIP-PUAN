/**
 * FormData from the Side expense form (SUC-23) → mutation input. Plain text only: the data layer parses
 * the amount and date again, checks every Member and category against the Trip, and splits on its own.
 * Who paid is never read from the form: it is the signed-in Member who records it.
 */

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

/**
 * `member` repeats, one per chosen memberId. The form has no "everyone" choice, so the split is always
 * the chosen Members ("some"); a `chargedTo` sent by the browser is ignored.
 */
export function sideExpenseInput(tripId: string, formData: FormData) {
  // SUC-113: the two switches of a no-pool Trip's form. Left out when the form doesn't show them.
  const payBack = text(formData, "payBack");
  const hide = text(formData, "hide");
  return {
    tripId,
    title: text(formData, "title"),
    amount: text(formData, "amount"),
    spentOn: text(formData, "spentOn"),
    categoryId: text(formData, "categoryId"),
    note: text(formData, "note"),
    chargedTo: "some",
    member: formData.getAll("member").filter((value): value is string => typeof value === "string"),
    ...(payBack && { payBack }),
    ...(hide && { hide }),
  };
}
