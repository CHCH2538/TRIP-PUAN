// S14 Approvals: the Money holder checks each Slip against their bank app, then confirms the amount
// received or rejects it with a reason (SUC-13). Look: ui-v1 S14. Words follow S08 record (SUC-10).
import type { Strings } from "@/strings";

export const approvals = {
  title: "To approve",
  slips: "Slips to check ({count})",
  /** On the Trip home, for the Money holder (S06a approval). */
  tripLink: "{count} to approve",
  homeRow: "{name}'s Slip",
  homeRowRemoved: "Slip from someone no longer in the Trip",
  homeReview: "Check Slip",
  /** The same button when only Advances are waiting (SUC-22), and when both kinds are. */
  homeReviewAdvances: "Check Advances",
  homeReviewAll: "Check all",
  clearTitle: "Nothing to approve",
  clearBody: "New items show up here, with a count on the Trip page.",
  backToTrip: "Back to Trip",
  holderChangingTitle: "Waiting for the new Money holder to accept",
  holderChangingBody: "Slips can't be confirmed or sent back until then.",
  failed: "Couldn't save. Try again.",

  // one Slip card
  slipAlt: "{name}'s Slip",
  /** SUC-75: the Slip thumbnail is a button that opens it full screen, to check against the bank app. */
  slipViewer: {
    view: "View Slip full screen",
    title: "Slip photo",
    close: "Close Slip photo",
    failed: "Couldn't load the photo",
    failedBody: "Maybe the connection. The Slip photo is still saved.",
  },
  who: "{name} · {collection}",
  sent: "Slip sent {time}",
  qrOk: "QR not used before",
  qrOkHelp: "Check the amount and the sender's name in your bank app before you confirm.",
  qrUnreadable: "Couldn't read the QR",
  qrUnreadableHelp: "Can't check if this Slip was used before. Find this transfer in your bank app before you confirm.",
  holderChanged: "Money holder changed after this Collection started",
  holderChangedHelp:
    "The money may have gone to the previous Money holder's account. Find it in your bank app before you confirm.",
  noCollection: "No Collection given",
  noCollectionHelp:
    "The confirmed amount all goes to {name}'s Balance, not to any Collection. Find it in your bank app before you confirm.",
  earlierHolder: "Sent to the previous Money holder",
  earlierHolderHelp:
    "You can't confirm this Slip. If the money did reach your account, record it yourself on the Collection page.",
  removedSender: "Someone no longer in the Trip",
  removedMember: "Sender has left the Trip",
  removedMemberHelp: "This Slip can't be confirmed. Tap “Reject” to clear it.",
  settling: "The Settlement has started",
  settlingHelp:
    "This Slip can't be confirmed now. Tap “Reject”, then have them send the transfers on the Settlement page instead.",
  reject: "Reject",
  received: "Money received",

  // The one-time toast after deciding, built from the records (ui-v1 S14 partialDone, overDone, rejected).
  toast: {
    confirmed: "Confirmed: {name} paid {amount}",
    confirmedLeft: "Confirmed: {name} paid {amount}, {left} left",
    confirmedOver: "Confirmed: {name} paid {amount}, {extra} over",
    /** No Collection: the whole amount goes to the Member's Balance. */
    confirmedBalance: "Confirmed: {amount} goes to {name}'s Balance",
    /** The Member only: the reason is for the sender alone. */
    rejected: "Reason sent to {name}",
    rejectedRemoved: "Rejected. This Slip isn't counted",
  },

  // S14 amount
  confirm: {
    title: "Confirm the amount received",
    owes: "To pay {amount}",
    amountLabel: "Received",
    statusHint: "Enter what actually reached the account, like 5,000",
    statusPaid: "Matches the amount to pay = Paid in full",
    statusPartial: "Less than {owed} = Part paid · {name} will have {left} left",
    statusOver: "More than {owed} = Paid in full · {extra} extra goes to {name}'s Balance",
    note: "Set to the amount to pay, because the Slip's QR has no amount. If a different amount came in, change it to match your bank app.",
    noteNoCollection: "The Slip's QR has no amount. Enter what actually reached the account, as your bank app shows.",
    statusBalance: "All of it goes to {name}'s Balance",
    checkedBank: "I found this money in my bank app",
    // Why the tick is needed: one line per cause that applies, then the shared line.
    whyHolderChanged:
      "The Money holder changed after this Collection started. The money may have gone to the previous Money holder.",
    whyUnreadable: "Couldn't read this Slip, so there's no way to check if it was used before.",
    whyNoCollection: "This Slip isn't tied to any Collection. The confirmed amount goes to {name}'s Balance.",
    findInBank: "Find this money in your bank app before you confirm.",
    // A Slip pays only for its sender (PM, SUC-13): a friend's part is recorded by hand.
    friendHint:
      "If they paid for a friend too, confirm only {name}'s part, then record the friend's part yourself on the Collection page.",
    submit: "Confirm {amount}",
    submitPlain: "Confirm",
    saving: "Confirming…",
    issues: {
      amount: {
        required: "Enter the amount received",
        invalid: "Use numbers, like 5,000",
        too_small: "Enter more than ฿0",
        // SUC-56 M4: the Settlement started after this Slip was sent.
        settling: "The Settlement has started, so this Slip can't be confirmed. Tap “Reject”, then have them send the transfers on the Settlement page instead.",
        member_removed: "Whoever sent this Slip has left the Trip, so it can't be confirmed. Tap “Reject” to clear it.",
      },
      checkedBank: {
        required: "Tick the box once you've found this money in your bank app",
      },
      other: "Check this field again",
    },
  },

  // S14 reject
  rejectSheet: {
    title: "Slip didn't pass",
    picksLabel: "Common reasons",
    /** Short label, then the full sentence it puts in the field. {holder}: the Money holder; {amount}: owed. */
    picks: [
      [
        "No money yet",
        "Nothing has reached {holder}'s account yet. Check in your bank app that the transfer went through, then send a new Slip.",
      ],
      [
        "Wrong amount",
        "The money received doesn't match the {amount} to pay for this Collection. Transfer the rest, then send a new Slip.",
      ],
      [
        "Wrong account",
        "The receiver's name on the Slip isn't {holder}. Check you sent it to the right account, then send a new Slip.",
      ],
      [
        "Blurry image",
        "The Slip image is blurry, so the amount and the receiver's name can't be read. Send the full Slip image again.",
      ],
    ],
    label: "Reason (required)",
    placeholder: "Tell {name} why it didn't pass and what to do next",
    help: "{name} will see this in the app",
    preview: "What {name} will see",
    cancel: "Cancel",
    submit: "Send reason",
    saving: "Sending…",
    issues: {
      reason: {
        required: "Add a reason so they know what to fix",
        too_long: "Reason's too long. Use 200 characters or fewer.",
      },
      other: "Check this field again",
    },
  },
} as const satisfies Strings["approvals"];
