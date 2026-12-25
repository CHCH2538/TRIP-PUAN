// SUC-116: the bot's 1:1 messages about a payment. To whoever is being paid when someone says they paid, and to
// whoever paid when that is confirmed or refused. The kicker is bot.kicker. 1:1 only, so a Member name and an
// amount may show (SUC-77 is about groups); never an account number, a QR or a link that acts by itself.
// The words say what someone reported. Only the receiver knows whether the money arrived.
import type { Strings } from "@/strings";

export const botPayment = {
  forWhat: "For",
  toPay: "To pay",
  left: "Left to pay",
  sideExpenses: "{n} Side {n|expense|expenses}",
  settlement: "Settlement",
  noCollection: "The pool, no Collection",
  openInApp: "See in the app",

  sent: {
    title: "{name} says they paid you",
    body: "Check your bank app first. Confirm once the money is in.",
    button: "Check and confirm",
    alt: "{name} says they paid you {amount}. Check your bank app, then confirm.",
  },
  sentOnBehalf: {
    title: "{name} says they paid {receiver}",
    body: "You confirm for {receiver}. Ask if the money is in, then confirm.",
    alt: "{name} says they paid {receiver} {amount}. You confirm for them.",
  },
  slip: {
    title: "{name} sent you a Slip",
    body: "Check the Slip and your bank app. Confirm once the money is in.",
    button: "See the Slip",
    alt: "{name} sent you a Slip · {what}. Check your bank app, then confirm.",
  },
  paidBack: {
    title: "{name} says you were paid back",
    body: "Didn't get it? Tell {name}.",
    alt: "{name} says you were paid back {amount} · {what}",
  },

  confirmed: {
    title: "{name} confirmed",
    paid: "Counted as paid. You're all done.",
    partly: "Part paid.",
    toBalance: "It's in the pool and counts toward your Balance.",
    alt: "{name} confirmed {amount} · {what}",
    altPartly: "{name} confirmed {amount} · {what}, {left} left to pay",
  },
  rejected: {
    title: "Slip didn't pass",
    reason: "Reason from {name}",
    body: "Not counted as paid yet.",
    bodyNoCollection: "Not counted as paid yet.",
    alt: "Slip didn't pass. From {name}: {reason}. Open the app to send a new one.",
    altFinal: "Slip didn't pass. From {name}: {reason}",
  },
  notReceived: {
    title: "{name} hasn't received it yet",
    titleOnBehalf: "{name} says {receiver} hasn't received it",
    body: "Check your bank app first. If it did go out, mark it sent again.",
    alt: "{name} says {amount} hasn't arrived. Check your bank app, then tell them again.",
  },
} as const satisfies Strings["botPayment"];
