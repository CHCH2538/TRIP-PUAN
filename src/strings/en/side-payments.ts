import type { Strings } from "..";

// SUC-85: Side payment. See th/side-payments.ts. English from Jira SUC-85 comments 12290 and 12383; where
// those give only Thai, the line below is a plain stand-in marked TODO(designer): English.
export const sidePayments = {
  title: "Side expenses I owe",
  rowSub: "{n} {n|bill|bills} · {amount}",

  choose: {
    lead: "Tick the bills to pay now, one transfer per person. You can pay until the Settlement starts. Unticked bills settle at the end.",
    groupName: "Pay back {name}", // TODO(designer): English
    groupSub: "{n} {n|bill|bills} · {amount} in all", // TODO(designer): English
    selectAll: "Select all", // TODO(designer): English
    clearSelected: "Clear selection", // TODO(designer): English
    billSub: "{date} · split {n} ways", // TODO(designer): English
    pay: "Pay {name} now {amount}",
    payEmpty: "Tick a bill first", // TODO(designer): English
    selected: "{k} of {n} {n|bill|bills} ticked", // TODO(designer): English
    alsoOwesMe: "{name} also owes you {amount} from other side expenses. If you wait for settling, the app nets them into one transfer.",
    inPayment: "Marked as sent", // TODO(designer): English
    tooMany: "You can tick up to 49 bills in one payment. Pay the rest in another one.",
    tooBig: "That total is more than the app can take in one payment. Tick fewer bills and pay in more than one go.",
    settlementStarted: "The Settlement has started, so you can't pay Side expenses now. Anything unconfirmed is already in the Settlement transfers.",
  },

  pay: {
    to: "Pay {name}",
    notSent: "Not sent yet", // TODO(designer): English
    sentPill: "Marked as sent", // TODO(designer): English
    confirmedPill: "Paid", // TODO(designer): English
    sent: "I paid {name}", // TODO(designer): English
    sending: "Saving…", // TODO(designer): English
    itemsTitle: "Bills in this payment", // TODO(designer): English
    itemsLine: "The app works this total out from the bills you ticked. Unticked bills settle at the end.", // TODO(designer): English
    waiting: "Waiting for {name} to confirm the money came in. Then these bills leave both your Balances.", // TODO(designer): English
    itemsLineWaiting: "While waiting for confirmation, you can't change the amount or the split of these {n} {n|bill|bills}.", // TODO(designer): English
    undo: "Undo “sent”", // TODO(designer): English
    notReceived: "{name} says the money hasn't come in. Check, then pay again or mark it as sent again.", // TODO(designer): English
  },

  cancel: {
    button: "Cancel this payment",
    help: "Not sent yet, so you can cancel. The {n} {n|bill goes|bills go} back to tick again, or settle at the end.",
    receiverLine: "{name} chose to pay this but hasn't sent it yet. You can cancel it to edit this expense.",
    receiverButton: "Cancel {name}'s payment",
    toastSender: "Cancelled. {n} {n|bill is|bills are} back to pay.",
    toastReceiver: "Cancelled. You can edit this expense again.",
    refusedSent: "{name} says it's sent, so it can't be cancelled. Check it came in and confirm, or tap “Not received”.",
    busy: "Cancelling…", // TODO(designer): English
  },

  confirm: {
    section: "Waiting for you to confirm", // TODO(designer): English
    rowTitle: "{name} says they paid you", // TODO(designer): English
    rowSub: "Side payment · {n} {n|bill|bills}", // TODO(designer): English
    title: "Did the money from {name} come in?", // TODO(designer): English
    description: "Check your bank app first. Once confirmed, these {n} {n|bill|bills} leave your Balance and {name}'s.", // TODO(designer): English
    yes: "It came in, confirm", // TODO(designer): English
    no: "Not received", // TODO(designer): English
    busy: "Confirming…", // TODO(designer): English
    toast: "Confirmed. {n} {n|bill leaves|bills leave} your Balance and {name}'s.", // TODO(designer): English
  },
} as const satisfies Strings["sidePayments"];
