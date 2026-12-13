// Share cards (SUC-42): the "แชร์ในกลุ่ม" button's feedback, and the text of the LINE cards a person
// sends with LIFF shareTargetPicker (ui-v1 C1, C2). The cards' kicker is tp.chatKicker.
// Group rule (SUC-77): a share card carries no Member name and no ฿ figure of any kind.
import type { Strings } from "@/strings";

export const share = {
  opening: "Opening LINE…",
  sent: "Shared in group",
  cancelled: "Not shared. Tap Share to try again.",

  /** C1 Trip invite. */
  invite: {
    title: "Join the trip",
    alt: "Join the trip: {trip}",
    route: "Route",
    dates: "Dates",
    join: "Join the Trip",
  },

  /** C2 Collection started. */
  collectionStarted: {
    title: "Collection {number} is open",
    alt: "{trip}: {title} · {count} {count|person|people} · Due {date}",
    due: "Due",
    from: "Collecting from",
    fromValue: "{count} {count|person|people}",
    /** In place of any amount (SUC-77): each Member sees their own behind the button. */
    amountInApp: "Tap Pay now to see how much you owe",
    pay: "Pay now",
  },

  /** "Share in group" on the Settling home (C6) and the Closed home (C7b). */
  inGroup: "Share in group",

  /** C6 Settlement started. Counts only (SUC-77): no Balance, no transfer amount, no total, no name. */
  settlementStarted: {
    title: "The Trip's over. Time to settle up",
    alt: "{trip}: {title} · {count} {count|transfer|transfers}",
    transfers: "Transfers",
    transfersValue: "{count} {count|transfer|transfers}",
    open: "See who pays whom",
  },

  /** C7a Settlement progress: counts only, never who is left. */
  settlementProgress: {
    title: "{done} of {total} {total|transfer|transfers} settled",
    alt: "{trip}: {done} of {total} {total|transfer|transfers} settled",
    left: "Left",
    leftValue: "{left} {left|transfer|transfers}",
    open: "See progress",
  },

  /** C7b Trip closed: in words, never "everyone has 0 left" (that is a Balance row). */
  settlementClosed: {
    title: "All settled. Trip closed",
    alt: "{trip}: {title}",
    everyone: "Everyone's settled up",
    open: "See the Trip summary",
    nextTrip: "Use Trip Puan for your next Trip",
  },

  /**
   * SUC-45: after a confirmation that made a Collection fully paid, when the celebration card couldn't
   * go to the group by itself (no linked group, or the month's messages are used up).
   */
  celebration: {
    /** One Collection fully paid; {collection} is its name ("เก็บเงินรอบที่ 2" or the custom name). */
    titleCollection: "{collection} is fully paid",
    /** Every Collection paid (the card C moment). */
    titleAll: "Every Collection paid",
    body: "It hasn't gone to the LINE group yet. Share it so everyone knows. It's sent in your name.",
    button: "Share in group",
  },
} as const satisfies Strings["share"];
