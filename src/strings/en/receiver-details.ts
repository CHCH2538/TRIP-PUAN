import type { Strings } from "..";

// SUC-87: a receiver's Receiving method as the person who pays them sees it. See th/receiver-details.ts.
export const receiverDetails = {
  label: {
    promptPay: "PromptPay",
    bank: "Bank",
    number: "Account no.",
    name: "Account name",
    amount: "Amount",
  },
  masked: "···· {last4}",
  maskedSr: "ending {last4}",
  copy: "Copy",
  copyWhat: "Copy {what}",
  showQr: "Show PromptPay QR for {amount}",
  noCopy: "This PromptPay number can't be copied. Use the QR instead.",
  toast: {
    bankNumber: "Copied {name}'s account number",
    promptPayNumber: "Copied {name}'s PromptPay number",
    amount: "Copied the amount",
  },
  none: {
    title: "{name} hasn't added a receiving account",
    body: "Ask {name} for their account in chat, or pay in cash, then tap “Sent”",
  },
  copyFailed: {
    title: "Couldn't copy",
    body: "This app can't copy it for you. Press and hold the number, then choose Copy.",
    hiddenAgain: "The number is hidden again when you close this.",
    close: "Close",
  },
  refused: "Couldn't copy. The transfer may have changed. Try again.",
} as const satisfies Strings["receiverDetails"];
