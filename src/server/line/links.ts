import "server-only";

/**
 * Where the bot's buttons go. With a LIFF ID the app opens inside LINE (https://liff.line.me/<id>/...,
 * which LIFF maps onto its endpoint URL, the site root); without one, the website itself. `origin` is
 * the site's origin: APP_ORIGIN, fixed config, never a request header.
 */
export type AppLinks = {
  /** S06 Trip home; also "me" (the Member's own standing) until S16 exists. */
  trip(tripId: string): string;
  /** My Trips. */
  trips(): string;
  /** S03 Create trip. Carries nothing about where the button was pressed: no group ID (SUC-47). */
  newTrip(): string;
  /** Pick which of my Trips to link to a LINE group (SUC-47). No group ID either: linking is the code. */
  linkTrip(): string;
  signIn(returnTo: string): string;
  /** S08 Collection detail. */
  collection(tripId: string, collectionId: string): string;
  /** S09 Pay. */
  pay(tripId: string, collectionId: string): string;
  /** S10 the Member's Slip for a Collection. */
  slip(tripId: string, collectionId: string): string;
  /** S12 Pool log. With a day (SUC-84), opened on that day's digest window, 20:00 Bangkok the day before to 20:00 on it, money out only (what the digest counts); nothing else. */
  poolLog(tripId: string, window?: string): string;
  /** S15, the รายจ่าย tab of a no-pool Trip (SUC-113). */
  sideExpenses(tripId: string): string;
  /** SUC-116: one Side payment's screen, where the receiver confirms. */
  sidePayment(tripId: string, paymentId: string): string;
  /** SUC-116: S15, the Settlement opened on one transfer. Once received, a transfer goes by its stored row's ID. */
  settlementTransfer(tripId: string, transferId: string): string;
  /** SUC-116: one Advance. */
  advance(tripId: string, expenseId: string): string;
  /** S14 Approvals, the Money holder's queue. */
  approvals(tripId: string): string;
  /** SUC-38 My PromptPay (SUC-62's notice when it changes). */
  myPromptPay(): string;
};

export function appLinks(options: { liffId: string | undefined; origin: string }): AppLinks {
  const base = options.liffId ? `https://liff.line.me/${options.liffId}` : options.origin.replace(/\/$/, "");
  const trip = (tripId: string) => `${base}/trips/${encodeURIComponent(tripId)}`;
  const collection = (tripId: string, collectionId: string) => `${trip(tripId)}/collections/${encodeURIComponent(collectionId)}`;
  return {
    trip,
    trips: () => `${base}/`,
    newTrip: () => `${base}/trips/new`,
    linkTrip: () => `${base}/link-trip`,
    signIn: (returnTo) => `${base}/sign-in?${new URLSearchParams({ returnTo })}`,
    collection,
    pay: (tripId, collectionId) => `${collection(tripId, collectionId)}/pay`,
    slip: (tripId, collectionId) => `${collection(tripId, collectionId)}/slip`,
    poolLog: (tripId, window) => `${trip(tripId)}/pool-log${window ? `?window=${encodeURIComponent(window)}&dir=out` : ""}`,
    sideExpenses: (tripId) => `${trip(tripId)}/side-expenses`,
    sidePayment: (tripId, paymentId) => `${trip(tripId)}/side-payments/${encodeURIComponent(paymentId)}`,
    settlementTransfer: (tripId, transferId) => `${trip(tripId)}/settlement?transfer=${encodeURIComponent(transferId)}`,
    advance: (tripId, expenseId) => `${trip(tripId)}/advances/${encodeURIComponent(expenseId)}`,
    approvals: (tripId) => `${trip(tripId)}/approvals`,
    myPromptPay: () => `${base}/account/promptpay`,
  };
}
