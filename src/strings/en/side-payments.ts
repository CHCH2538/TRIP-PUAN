import type { Strings } from "..";

// SUC-85: Side payment. See th/side-payments.ts. English from Jira SUC-85 comments 12290 and 12383 and the
// designer's English review on PR #299.
export const sidePayments = {
  title: "Side expenses I owe",
  rowSub: "{n} {n|bill|bills} · {amount}",

  choose: {
    lead: "Tick the bills to pay now, one transfer per person. You can pay until the Settlement starts. Unticked bills settle at the end.",
    groupName: "Pay back {name}",
    groupSub: "{n} {n|bill|bills} · {amount} in all",
    selectAll: "Tick all",
    clearSelected: "Untick all",
    billSub: "{date} · split {n} ways",
    pay: "Pay {name} now {amount}",
    payEmpty: "Tick a bill first",
    selected: "{k} of {n} {n|bill|bills} ticked",
    alsoOwesMe: "{name} also owes you {amount} from other Side expenses. If you wait for the Settlement, the app nets them into one transfer.",
    inPayment: "Sent",
    tooMany: "You can tick up to 49 bills in one payment. Pay the rest in another one.",
    tooBig: "That total is more than the app can take in one payment. Tick fewer bills and pay in more than one go.",
    settlementStarted: "The Settlement has started, so you can't pay Side expenses now. Anything unconfirmed is already in the Settlement transfers.",
  },

  pay: {
    to: "Pay {name}",
    notSent: "Not sent yet",
    sentPill: "Sent",
    confirmedPill: "Paid",
    sent: "I've paid {name}",
    sending: "Letting them know…",
    itemsTitle: "Bills in this payment",
    itemsLine: "The app worked out this amount from the bills you ticked. Unticked bills go into the Settlement.",
    waiting: "Waiting for {name} to confirm the money came in. Then these bills leave both your Balances.",
    itemsLineWaiting: "Until it's confirmed, nobody can change the amount or the split of these {n} {n|bill|bills}.",
    undo: "Undo “Sent”",
    notReceived: "{name} says the money hasn't come in. Check your bank app, then pay again or mark it sent again.",
  },

  cancel: {
    button: "Cancel this payment",
    help: "Not sent yet, so you can cancel. The {n} {n|bill goes|bills go} back to tick again, or settle at the end.",
    receiverLine: "{name} chose to pay this but hasn't sent it yet. You can cancel it to edit this expense.",
    receiverButton: "Cancel {name}'s payment",
    toastSender: "Cancelled. {n} {n|bill is|bills are} back to pay.",
    toastReceiver: "Cancelled. You can edit this expense again.",
    refusedSent: "{name} says it's sent, so it can't be cancelled. Check it came in and confirm, or tap “Not received”.",
    busy: "Cancelling…",
  },

  solo: {
    note: "Nobody else in this trip can confirm for {name}. Once you tap Sent, these {n} {n|bill leaves|bills leave} your Balance and {name}'s.",
    button: "Sent, confirm it",
    confirmTitle: "Confirm this payment yourself?",
    confirmBody: "{amount} to {name} ({n} {n|bill|bills}) leaves your Balance and {name}'s, and can't be undone. The history records that nobody else could confirm.",
    confirm: "Sent, confirm",
    confirmedSub: "Confirmed {when} · nobody else could confirm",
  },

  settlementNotice: "Side payments that weren't confirmed were cancelled. They're already in the Settlement.",

  lock: {
    pending: "This bill is in a Side payment waiting to be confirmed, so its amount and split can't change.",
    paid: "This bill is paid, so its amount and split can't change.",
  },

  /** The Side expense detail, under the amount of a share whose payment is confirmed (in place of "Owes you"). */
  sharePaid: "Paid back",

  confirm: {
    section: "Waiting for you to confirm",
    rowTitle: "{name} says they paid you",
    rowSub: "{n} Side {n|expense|expenses}",
    title: "Did the money from {name} come in?",
    description: "Check your bank app first. Once confirmed, these {n} {n|bill|bills} leave your Balance and {name}'s.",
    yes: "It came in, confirm",
    no: "Not received",
    busy: "Confirming…",
    toast: "Confirmed. {n} {n|bill leaves|bills leave} your Balance and {name}'s.",
  },
} as const satisfies Strings["sidePayments"];
