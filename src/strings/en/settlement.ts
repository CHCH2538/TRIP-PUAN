// The Settlement (SUC-27): one set of transfers that brings every Balance to zero, in the Settling phase.
// Inside the app only, so amounts and Balances show here (never on a share card or in a group). A
// transfer is done when the person receiving it taps ได้รับแล้ว; there is no Slip check. Money left in
// the Pool wallet is paid out by the Money holder in the same set, as "กองกลาง".
import type { Strings } from "@/strings";

export const settlement = {
  /** A party that is the Pool wallet. The Money holder pays or receives for it. */
  pool: "Pool wallet",
  poolBy: "Pool wallet ({name} sends)",
  poolTo: "Pool wallet ({name} receives)",
  me: "{name} (you)",

  // Before the Settlement exists (Trip home, Settling).
  start: {
    title: "Settlement",
    body: "The Trip's over. Tap start to see who sends money to whom. The app keeps transfers as few as possible and already counts what's left in the Pool wallet, Advances and Side expenses.",
    button: "Start Settlement",
    pending: "Working out transfers…",
    /** Everyone else, until the Trip creator or the Money holder starts it. {names}: theirs. */
    waiting: "Waiting for {names} to start the Settlement",
    namesJoin: " or ",
    failed: "Couldn't start. Try again.",
  },

  // The Trip home section once it exists.
  section: {
    pay: "I need to send",
    receive: "I'll receive",
    payTo: "Send to {name}",
    payFromPool: "Send from Pool wallet to {name}",
    receiveFrom: "Receive from {name}",
    receiveIntoPool: "Into Pool wallet from {name}",
    /** Under a row: who confirms it. */
    confirmsIt: "{name} confirms it",
    youConfirm: "You confirm when the money's in",
    noQr: "No PromptPay yet · pay as agreed",
    /** The one primary: the first transfer still to make. */
    payButton: "Send {amount} to {name}",
    nothing: "Nothing for you to send or receive. Your Balance is all square.",
    allDone: "All your transfers are settled",
    whole: "Whole Trip",
    seeAll: "See all",
    progress: "{done} of {total} settled",
    /** For a receiver with no PromptPay on file, over the way in to add one (SUC-38). */
    addPromptPay: "Add your PromptPay so people sending you money can scan a QR.",
  },

  status: {
    todo: "Not sent",
    sent: "Marked sent",
    received: "Received",
  },

  /** A record changed after the Settlement was made: what is done stays, the rest was worked out again. */
  recalculated: {
    title: "Transfers changed {date}",
    body: "Someone edited a money record after the Settlement started. Transfers already confirmed still count, so don't send them again. The app worked out the rest again. Check your transfers below.",
  },

  // Every transfer, for everyone (S06c progress).
  list: {
    /** The screen's TopBar. */
    screenTitle: "All transfers",
    title: "Who sends to whom",
    count: "{count} {count|transfer|transfers}",
    /** When every transfer is received. */
    allReceived: "Every transfer is received and everyone's Balance is ฿0.",
    /** Until then. */
    closeHint: "Once every transfer is received, the Trip creator can close the Trip.",
    empty: "No transfers needed. Everyone's all square.",
    from: "{from} → {to}",
  },

  // The payer's sheet (S15 pay).
  pay: {
    title: "Settle up",
    to: "Send to {name}",
    fromPool: "Send from Pool wallet to {name}",
    qrLabel: "PromptPay QR, {amount} to {name}",
    qrTo: "{name} · {masked}",
    amountInQr: "The amount is already in the QR",
    longPressSave: "Press and hold the QR to save it",
    /** The receiver has no PromptPay on file: no QR, pay them directly. */
    noQrTitle: "{name} hasn't added PromptPay yet",
    noQrBody: "Pay {name} whatever way works, like asking for their account number in chat or paying cash, then tap “Sent”.",
    note: "Once you've sent it, tap “Sent”. {name} confirms they got it.",
    sent: "Sent",
    sending: "Letting them know…",
    /** After Sent, until the receiver confirms. */
    waiting: "Told {name} at {when} · waiting for {name} to confirm",
    close: "Close",
  },

  // The receiver's sheet (S15 receive).
  receive: {
    title: "Receive money",
    from: "Receive from {name}",
    intoPool: "Into Pool wallet from {name}",
    sentAt: "{name} said they sent it at {when}",
    notSent: "{name} hasn't said they've sent it yet. If the money's in, you can confirm now.",
    check: "Check your bank app before you confirm",
    confirm: "Received",
    confirming: "Confirming…",
  },

  /** Someone who neither pays nor receives it opens a transfer. */
  view: {
    title: "Transfer",
    waitingFor: "Waiting for {name} to confirm they got it",
  },

  // Both sides, once the receiver confirmed (S15 done).
  done: {
    stamp: "Settled",
    title: "This transfer is settled",
    line: "{from} → {to} {amount}",
    confirmedBy: "{name} confirmed at {when}",
    finish: "Done",
  },

  // Errors from the sheets.
  changed: {
    title: "The transfers changed before you saved",
    body: "Someone edited a money record, so the app worked out the transfers again. What you just did wasn't saved. Load the latest transfers, then do it again.",
    action: "Load latest transfers",
  },
  /** C7 progress, shared to the group as text: counts only, never an amount or a name. */
  share: {
    button: "Share progress in group",
    text: "Trip “{trip}”: {done} of {total} {total|transfer|transfers} settled. Open yours: {url}",
    textDone: "Trip “{trip}” is fully settled ({total} {total|transfer|transfers}). See them: {url}",
  },
  /** The reads disagreed twice (a record was changing): nothing was saved. */
  tryAgain: {
    title: "Can't show the transfers yet",
    body: "Someone is editing a money record right now. Nothing of yours changed. Wait a moment, then load again.",
    action: "Load again",
  },
  forbidden: "This transfer isn't yours.",
  closed: "This Trip is Closed. Nothing can be changed.",
  failed: "Couldn't save. Try again.",
} as const satisfies Strings["settlement"];
