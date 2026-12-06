// Pay into the Pool wallet with a PromptPay QR (SUC-11). Look: ui-v1 S09.
import type { Strings } from "@/strings";

export const pay = {
  title: "Pay into the Pool wallet",
  collection: "Collection {number}",
  due: "Due {date}",
  early: "Not due yet. You can pay early.",
  qrLabel: "PromptPay QR: {amount} to {name}",
  payTo: "PromptPay {name} (Money holder)",
  amountInQr: "The amount is already in the QR",
  /** Screen readers, in place of the masked ID ("xxx-xxx-4821"), which they read letter by letter. */
  promptPayEnds: "PromptPay ending {digits}",
  longPressSave: "Or press and hold the QR to save it",
  stepsLabel: "How to pay",
  stepScan: "Scan",
  stepTransfer: "Transfer",
  stepSlip: "Send Slip",
  sendSlip: "Paid? Send Slip",
  saveQr: "Save QR",
  saving: "Saving…",
  saved: "QR saved. Open your bank app and scan it from your photos.",
  saveFailed: "Couldn't save the QR. Take a screenshot instead.",
  saveFailedOnCard: "Couldn't save the QR. Tap “Show PromptPay QR” and take a screenshot instead.",
  saveRefusedOnCard: "Couldn't save the QR. The transfer may have changed.",
  // SUC-105: pay part of what is owed first. {owed} and {left} come with their ฿ (formatBaht).
  changeAmount: "Change amount",
  amountLabel: "How much to pay now",
  amountHelp: "You owe {owed} in all. You can pay part of it first.",
  makeQr: "Make new QR",
  payFull: "Pay all {owed}",
  partPill: "Part payment",
  partLine: "Of {owed} owed · {left} left after this",
  qrPlaceholder: "Tap “Make new QR” and the QR shows here",
  amountErrors: {
    empty: "Enter the amount to pay",
    notNumber: "Enter a number, e.g. 500",
    tooSmall: "Enter an amount above ฿0",
    over: "You can pay up to the {owed} you owe",
    owedChanged: "What you owe has changed. See the new amount above.",
  },
  holderChangingTitle: "The Money holder is changing",
  holderChangingBody: "Wait for the new Money holder to accept, then come back to pay. No QR until then.",
} as const satisfies Strings["pay"];
