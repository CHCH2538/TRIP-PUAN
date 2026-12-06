// Close a Trip (SUC-28). Only the Trip creator closes, in the Settling phase. A Closed Trip is read-only
// for good: every Member can still open it, nobody can change its money records, Members, Collections or
// Itinerary, in the app or through the bot. Closing before every transfer is received needs an explicit
// tick and is written to change history. Closed is the end of a Trip, not the same as Archived (SUC-46),
// which only puts a Trip away and can be undone.
import type { Strings } from "@/strings";

export const closeTrip = {
  // The Trip home, Settling, under the Settlement.
  section: {
    title: "Close Trip",
    /** The Trip creator, every transfer received. */
    ready: "Every transfer is received and everyone's Balance is ฿0. Close the Trip to keep the records as they are.",
    /** The Trip creator, some not received yet. {left}: how many. */
    notReady: "{left} {left|transfer|transfers} not received yet. If the group has agreed, you can still close.",
    button: "Close Trip",
    /** Everyone else, once every transfer is received. {name}: the Trip creator. */
    waiting: "Every transfer is received. Waiting for {name} to close the Trip.",
  },

  // The sheet, every transfer received.
  sheet: {
    title: "Close this Trip?",
    points: [
      "Everyone can still open the Trip and all its records",
      "No more adding, editing or deleting money records, Members, Collections or the Itinerary, in the app or through the bot",
      "The Invite link stops working",
      "Once Closed, the Trip can't be reopened",
    ],
    confirm: "Close Trip",
    pending: "Closing Trip…",
    cancel: "Cancel",
  },

  // The same sheet when some transfers are not received yet: the explicit confirmation.
  unsettled: {
    title: "Not everything's received. Close the Trip anyway?",
    lead: "No one has confirmed receiving these {left} of {total} {total|transfer|transfers}:",
    row: "{from} → {to}",
    points: [
      "Open transfers stay as they are and can't be confirmed later",
      "Everyone will see the Trip was Closed before everything was received",
      "Change history will record that you closed the Trip before everything was received",
    ],
    agree: "The group agreed it's OK to close",
    agreeSub: "e.g. you paid each other outside the app, or let the amount go",
    /** Under the disabled button until the box is ticked. */
    agreeFirst: "Tick the box above first to close the Trip",
    confirm: "Close Trip anyway",
  },
  /** The open transfers' pills, as the Settlement shows them. */
  status: { todo: "Not sent", sent: "Marked sent" },

  // Errors from the sheet.
  changed: {
    title: "The transfers changed before you closed the Trip",
    body: "Someone confirmed or edited a money record meanwhile. The Trip isn't Closed. Load the latest transfers, check them, then close it again.",
    action: "Load latest transfers",
  },
  forbidden: "Only the Trip creator can close the Trip.",
  failed: "Couldn't close the Trip. Try again.",
  /** The toast after closing. No Trip name (the toast text rides in the URL). */
  toast: "Trip Closed",

  // A Closed Trip's home.
  closed: {
    /** The row into every transfer, read-only. */
    settlement: "Settlement",
    settlementAll: "All {total} {total|transfer|transfers} received",
    settlementPart: "Closed with {done} of {total} received",
    /** The hero, in place of "Everyone at ฿0", when it was closed before every transfer was received. */
    heroUnsettled: "{left} still open",
  },
} as const satisfies Strings["closeTrip"];
