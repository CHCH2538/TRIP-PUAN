// The Money holder's PromptPay, typed or read from their own bank QR, and changed at any time
// (SUC-48). The app reads only the account out of the picture and keeps drawing its own QR with each
// Member's exact amount: the picture is never kept and never shown to payers. Masked IDs only.
import type { Strings } from "@/strings";

export const receivingAccount = {
  /** Kind of PromptPay ID, before the masked value. */
  kind: { phone: "Mobile", "national-id": "National ID", ewallet: "e-Wallet ID" },
  /** SUC-53: the server can't save a PromptPay right now (no key in Production). Every screen that saves one. */
  unavailable: "Can't save PromptPay right now. Try again later.",
  upload: {
    or: "or",
    button: "Upload my QR",
    help: "Use the PromptPay QR for receiving money from your bank app.",
    reading: "Reading QR…",
    /** Every refused message ends with the other way, so nobody is stuck. */
    typeInstead: "Or type your mobile number instead",
  },
  refused: {
    "no-qr": { title: "No QR in this picture", body: "Try a picture where the whole QR is clear." },
    "not-payment": { title: "This isn't a QR for receiving money", body: "Use the PromptPay QR for receiving money from your bank app." },
    "not-promptpay": {
      title: "This isn't your PromptPay QR",
      body: "Shop, bill payment and foreign QRs won't work. Use your own PromptPay QR for receiving money.",
    },
    damaged: { title: "Can't read this QR", body: "The picture may be blurry or the QR damaged. Try a new screenshot." },
  },
  confirm: {
    title: "Get paid into this account?",
    to: "Transfers go to PromptPay {masked}",
    /** Screen readers: the masked value reads letter by letter. */
    toSr: "Transfers go to PromptPay {kind} ending in {digits}",
    privacy: "We only read the account number from the picture. The picture isn't kept, and no one sees it.",
    hadAmount: "This QR has an amount in it. We only use the account number. Each Collection keeps its own amount.",
    use: "Use this account",
    another: "Pick another",
  },
  /** Set from an upload and confirmed, in the field's place. */
  fromQr: "From your QR",
  clear: "Change",
  row: {
    title: "Receiving PromptPay",
    sub: "{kind} {masked}",
  },
  change: {
    title: "Change receiving PromptPay",
    current: "Receiving into",
    lead: "New account",
    help: "Change it any time. Every pay QR will go to the new account.",
    submit: "Change account",
    same: "That's the same account. Enter the new one you want to use.",
    sheetTitle: "Switch to this account?",
    from: "From {masked}",
    to: "To {masked}",
    points: [
      "Every pay QR goes to the new account right away.",
      "For 7 days, Members see a notice on the pay screen that you changed accounts.",
      "Confirmed money doesn't change.",
    ],
    /** SUC-62: the sheet when the new account waits 12 hours (something was paid). Draft: designer to review. */
    waitPoints: ["Everyone keeps paying into the current account for 12 hours, then the new one starts.", "Confirmed money doesn't change."],
    /** SUC-62 (designer 12208 §4e): above the save button while a change waits. */
    pendingLine: "A change is already pending. Saving a new account replaces it and restarts the 12 hours.",
    confirm: "Change account",
    pending: "Changing…",
    cancel: "Cancel",
    forbidden: "Only the Money holder can change the receiving account.",
    failed: "Couldn't change it. Try again.",
    invalid: "Use a 10-digit mobile number or 13-digit national ID number linked to PromptPay",
    toast: "Receiving PromptPay changed",
    /** SUC-62 (designer 12208 §4f): saved, and it waits. `{when}`: the day and Bangkok time. */
    toastWaiting: "Saved. The new account starts {when}.",
  },
  /** The 7-day notice on the pay screen (S09) and the Collection screen. */
  notice: {
    title: "{name} changed the receiving account on {date}",
    body: "The QR on this page is for the new account. If you saved the old QR, use this one instead.",
  },
} as const satisfies Strings["receivingAccount"];
