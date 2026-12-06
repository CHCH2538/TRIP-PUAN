/** A row ID as the data layer accepts it. A back link is built only from one of these, never a raw path. */
const ROW_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/;

export type MyPromptPayToast = "saved" | "changed" | "removed";

/** The Trip whose Members screen (S16) opened this one, or undefined. Anything else is ignored. */
export function fromTripOf(from: string | string[] | undefined): string | undefined {
  return typeof from === "string" && ROW_ID.test(from) ? from : undefined;
}

/** Where the screen goes back to: that Trip's Members screen, else My Trips. */
export function backHrefOf(fromTrip: string | undefined): string {
  return fromTrip ? `/trips/${fromTrip}/members` : "/";
}

/**
 * This screen, keeping a checked Trip ID. `reauth`: a save was refused for a sign-in too old for a change,
 * so the screen asks for a fresh one (SUC-48).
 */
export function screenHrefOf(fromTrip: string | undefined, options: { reauth?: boolean } = {}): string {
  const query = new URLSearchParams();
  if (fromTrip) query.set("from", fromTrip);
  if (options.reauth) query.set("reauth", "1");
  const search = query.toString();
  return search ? `/account/promptpay?${search}` : "/account/promptpay";
}

/**
 * After a save or remove: back to the Members screen with the toast, else this screen with it.
 * `waiting` (ADR 0008: a replace that waits) always comes back to this screen, where the person sees
 * that it waits and can cancel it.
 */
export function doneHrefOf(fromTrip: string | undefined, toast: MyPromptPayToast | "waiting"): string {
  if (toast === "waiting") return `${screenHrefOf(fromTrip)}${fromTrip ? "&" : "?"}promptPay=waiting`;
  return fromTrip ? `/trips/${fromTrip}/members?promptPay=${toast}` : `/account/promptpay?promptPay=${toast}`;
}

/** The toast a `?promptPay=` query asks for, or null. */
export function toastOf(value: string | string[] | undefined): MyPromptPayToast | null {
  return value === "saved" || value === "changed" || value === "removed" ? value : null;
}
