// A Member's own PromptPay for the Settlement (SUC-38): typed, or read from their own bank QR, the same
// way as the Money holder's (SUC-48). One per person, used in every Trip. Only Members who owe them see
// it, and only while a Trip is Settling, as a QR with the exact amount and the last 4 digits. The
// picture is never kept. Only the Member themselves adds, changes or removes it.
import type { Strings } from "@/strings";

export const myPromptPay = {
  title: "My PromptPay",
  lead: "Add it, and when it's time to settle up, anyone who owes you can scan a QR and pay. No asking for account numbers in chat.",

  /** Always on the screen, before anything is typed: who sees it, when. */
  who: {
    title: "Who sees it",
    points: [
      "Only people who owe you, and only while the Trip is Settling.",
      "The app shows only the last 4 digits. No one else in the Trip sees it.",
      "Used in all your Trips. Change or remove it any time.",
    ],
  },

  label: "Mobile number or national ID number linked to PromptPay",
  help: "10-digit mobile number or 13-digit national ID number",
  /** The QR had an amount in it: the Settlement sets each amount. */
  hadAmount: "This QR has an amount in it. We only use the account number. Each amount will be what that person owes you.",
  save: "Save PromptPay",
  saving: "Saving…",

  /** The account set now. */
  current: "Receiving into",
  change: "Change",
  remove: "Remove PromptPay",
  newLabel: "New account",
  cancel: "Cancel",

  changeSheet: {
    title: "Switch to this account?",
    from: "From {masked}",
    to: "To {masked}",
    points: ["Anyone who hasn't paid you yet sees the new account's QR right away.", "Money you've already marked received doesn't change."],
    confirm: "Change account",
    pending: "Changing…",
  },

  /** Not a delete of money: the normal button style, and it can be added again. */
  removeSheet: {
    title: "Remove your PromptPay?",
    points: ["People who owe you won't see a QR and will have to pay you another way.", "You can add it again any time."],
    confirm: "Remove PromptPay",
    pending: "Removing…",
  },

  /** The way in: on Members (S16), the Settlement and the website Account (S18). */
  row: {
    title: "My PromptPay",
    set: "{kind} {masked}",
    none: "Not added · Add it so people paying you can scan",
  },

  toast: {
    saved: "PromptPay saved",
    changed: "PromptPay changed",
    removed: "PromptPay removed",
    waiting: "Your new account starts in {hours} {hours|hour|hours}.",
  },

  invalid: "Use a 10-digit mobile number or 13-digit national ID number linked to PromptPay",
  same: "That's the same account. Enter the new one you want to use.",
  failed: "Couldn't save. Try again.",
} as const satisfies Strings["myPromptPay"];
