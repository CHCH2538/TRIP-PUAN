// SUC-62: the bot's notices when a Trip's receiving account changes, when a new Money holder accepts,
// and when someone changes their own PromptPay. Copy: designer-lead, Jira SUC-62 comment 12208 §5.
// Builders: src/server/line/receiving-account-notices.ts. Rules (security 12188): at most the last 4
// digits of an account, never in a group; never an account owner's name, a QR, an amount or a payment
// prompt; the button only opens the app (no cancel link, no code).
import type { Strings } from "@/strings";

export const botReceivingAccount = {
  open: "Open in app",
  waiting: {
    title: "{name} asked to change the receiving account for “{trip}”",
    titleYou: "You asked to change the receiving account for “{trip}”",
    body: "The new account ending {last4} starts {when}. Until then, the old account ending {oldLast4} stays in use.",
    next: "If you didn't ask for this, open the app and cancel before {when}.",
    nextYou: "If this wasn't you, open the app and cancel before {when}.",
    group: "The Money holder asked to change the Trip's receiving account. It takes effect {when}. Check the account in the app before you pay.",
  },
  changed: {
    title: "{name} changed the receiving account for “{trip}”",
    body: "It's now the account ending {last4}.",
    next: "If this wasn't you, open the app and change it back.",
    group: "The Money holder changed the Trip's receiving account. Check the account in the app before you pay.",
  },
  accepted: {
    group: "This Trip has a new Money holder. Check the account in the app before you pay.",
    title: "{name} accepted Money holder",
    titleYou: "You're now the Money holder for “{trip}”",
    body: "The Trip's money goes to the PromptPay ending {last4}.",
    next: "If that looks wrong, ask someone else to be Money holder in the app, as long as nobody has paid yet.",
  },
  ownPromptPay: {
    title: "Your PromptPay was changed",
    body: "It's now the one ending {last4}.",
    next: "If this wasn't you, open the app and change it back.",
  },
  ownAccount: {
    promptPay: "PromptPay ending {last4}",
    bank: "{bank} ending {last4}",
    waiting: {
      title: "You asked to change your Personal account",
      body: "Your new account, {account}, starts {when}. Until then, people paying you don't see it.",
      next: "If this wasn't you, open the app and cancel before {when}.",
    },
    // SUC-96: copy by the designer (Jira SUC-96 comment 12391, v2). No account named, no digits, no placeholders.
    cancelled: {
      title: "Your Personal account change was cancelled",
      body: "The new account you asked for won't start.",
      next: "If you didn't cancel it, open the app and add the new account again.",
    },
    removed: {
      title: "Your Personal account was removed",
      body: "People who owe you won't see an account and will have to ask you.",
      next: "If you didn't remove it, open the app and add it again. A new account waits before it starts.",
    },
    changed: {
      title: "Your Personal account was changed",
      body: "It's now {account}.",
    },
  },
} as const satisfies Strings["botReceivingAccount"];
