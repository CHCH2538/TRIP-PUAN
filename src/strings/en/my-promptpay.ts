// A Member's own account for the Settlement (SUC-38), their Personal account (ADR 0008): PromptPay,
// typed or read from their own bank QR the same way as the Money holder's (SUC-48), or a bank account
// (SUC-87). One per person, used in every Trip. Only Members who owe them see it, and only while a Trip
// is Settling: a QR with the exact amount, or the bank and the last 4 digits. The picture is never
// kept. Only the Member themselves adds, changes or removes it.
import type { Strings } from "@/strings";

export const myPromptPay = {
  title: "My personal account",
  screenLine: "Used in all your Trips · Not a Trip account",
  lead: "Add it, and when it's time to settle up, anyone who owes you sees how to pay you in the app. No asking for account numbers in chat.",

  /** Always on the screen, before anything is typed: who sees it, when. */
  who: {
    title: "Who sees it",
    points: [
      "Only people who owe you, and only while the Trip is Settling.",
      "The app shows only the last 4 digits. No one else in the Trip sees it.",
      "Used in all your Trips. Change or remove it any time.",
    ],
    bankPoint: "Payers see the bank, the last 4 digits and a short name. The full number and name reach them only when they tap Copy.",
    notInGroup: "Never shown in a LINE group.",
  },

  method: {
    how: "Receive by",
    promptPay: { label: "PromptPay", sub: "Mobile number or national ID number · payers can scan a QR" },
    bank: { label: "Bank account", sub: "Bank, account number and account name · payers tap Copy" },
    bankSaved: "{bank} ···· {last4}",
    bankSavedSr: "{bank} ending {last4}",
    promptPaySaved: "···· {last4}",
  },

  label: "Mobile number or national ID number linked to PromptPay",
  help: "10-digit mobile number or 13-digit national ID number",
  /** The QR had an amount in it: the Settlement sets each amount. */
  hadAmount: "This QR has an amount in it. We only use the account number. Each amount will be what that person owes you.",
  save: "Save receiving account",
  saving: "Saving…",

  bank: {
    bankLabel: "Bank",
    pick: "Choose a bank",
    bankMissing: "Choose a bank",
    numberLabel: "Account no.",
    help: "10–15 digits, as in your passbook. No dashes.",
    invalid: "Account numbers have 10 to 15 digits",
    nameLabel: "Account name",
    nameHelp: "The name in your passbook. Payers match it with the name their bank app shows before they pay.",
    nameMissing: "Add the name on the account",
    nameInvalid: "Use only letters, digits, spaces and . , ' & ( ) / - (100 characters at most)",
    remove: "Remove bank account",
    removeTitle: "Remove this bank account?",
    removePoint: "People who owe you won't see an account number and will have to ask you.",
  },

  confirm: {
    title: "Check the account before saving",
    body: "Check each digit against your passbook or bank app. If the number is wrong, money from friends goes to someone else's account, and this app can't get it back.",
    ok: "Correct, save",
    back: "Go back and edit",
    waitsAfterRemove: "This account starts in {hours} {hours|hour|hours}. Until then, people paying you see no account.",
  },

  /** The account set now. */
  current: "Receiving into",
  change: "Change",
  remove: "Remove PromptPay",
  newLabel: "New account",
  cancel: "Cancel",

  changeSheet: {
    title: "Change your personal account to this one?",
    from: "From {masked}",
    to: "To {masked}",
    points: [
      "The new account starts in {hours} {hours|hour|hours}. Until then, people paying you still see the old one.",
      "After that, anyone who hasn't paid you yet sees the new account's QR.",
      "Money you've already marked received doesn't change.",
      "If the old account is wrong, cancel, remove it first, then add the new one. Payers then see no account while you wait.",
    ],
    confirm: "Change account",
    pending: "Changing…",
  },

  /** Not a delete of money: the normal button style, and it can be added again. */
  removeSheet: {
    title: "Remove your PromptPay?",
    points: ["People who owe you won't see a QR and will have to pay you another way.", "You can add one again, but it starts {hours} {hours|hour|hours} later."],
    confirm: "Remove PromptPay",
    pending: "Removing…",
  },

  wait: {
    title: "Your new account starts in {hours} {hours|hour|hours}.",
    starts: "Your new account {newMasked} starts {when}. Until then, people paying you still see {oldMasked}.",
    startsNoOld: "Your new account {newMasked} starts {when}.",
    why: "Every account change waits {hours} {hours|hour|hours}. If you didn't ask for this change, cancel it.",
    cancel: "Cancel the change",
  },

  /** The way in: on Members (S16), the Settlement and the website Account (S18). */
  row: {
    title: "My personal account",
    set: "{account} · Friends pay you back into this account, in every Trip",
    none: "Not added yet · Add it so friends who pay you back can scan and pay",
    waiting: "New account {newMasked} starts {when} · Tap to see or cancel",
    waitingPill: "Change waiting",
  },

  homeWaiting: {
    title: "You asked to change your Personal account",
    body: "The new account starts {when}. If you didn't ask for this, cancel before then.",
    action: "See or cancel",
  },

  toast: {
    saved: "Personal account saved",
    changed: "Personal account changed",
    removed: "Personal account removed",
    waiting: "Your new account starts in {hours} {hours|hour|hours}.",
  },

  invalid: "Use a 10-digit mobile number or 13-digit national ID number linked to PromptPay",
  same: "That's the same account. Enter the new one you want to use.",
  failed: "Couldn't save. Try again.",
} as const satisfies Strings["myPromptPay"];
