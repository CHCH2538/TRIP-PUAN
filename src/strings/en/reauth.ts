// A fresh LINE sign-in before a risky step (SUC-48, SUC-54, SUC-62): the receiving account, my own
// PromptPay, accepting Money holder, deleting my account. Copy: designer, SUC-62 comment 12208.
import type { Strings } from "@/strings";

export const reauth = {
  title: "Confirm it's you first",
  /** Why, per step. One short line each. */
  reason: {
    promptpay: "Every Member pays into this account, so confirm with LINE before you change it.",
    /** /account/promptpay: the person's own PromptPay, paid into at the Settlement. */
    myPromptPay: "Friends pay you into this account at the Settlement, so confirm with LINE before you add or change it.",
    acceptHolder: "The Money holder takes everyone's money into their own PromptPay, so confirm with LINE before you accept.",
    deleteAccount: "Deleting your account can't be undone, so confirm with LINE first.",
  },
  /** One tap (a phone's first try): no email or password is mentioned. */
  how: "LINE opens and brings you straight back here. Nothing to type.",
  button: "Confirm with LINE",
  busy: "Opening LINE…",
  comeBack: "You'll come back to this screen after.",
  cancel: "Cancel",
  /** Back from LINE without a sign-in: they backed out (information), or LINE failed (an error). */
  cancelled: { title: "Not confirmed yet", body: "Tap the button below to sign in again." },
  failed: { title: "Not confirmed yet", body: "Couldn't sign in with LINE. Try again." },
  /** On a phone, after the one-tap try came back unproven: the password route. */
  fallback: {
    title: "LINE couldn't confirm it by itself",
    body: "The next step is to sign in to LINE again.",
    asks: "LINE will ask for your LINE email and password.",
    where: "Never set them? Do it in the LINE app: Home › Settings › Account.",
    button: "Sign in to LINE with a password",
    noPassword: "I don't have a LINE password",
    noPasswordHint: "If you only use LINE with your phone number, you may not have one.",
    /** The "no LINE password" sheet. */
    sheet: {
      title: "Set a LINE password first",
      steps: [
        "Open LINE. Tap Home, then Settings (the gear).",
        "Tap Account, then set an Email address and a Password.",
        "LINE sends a code to that email. Enter it to finish.",
        'Come back here and tap "Sign in to LINE with a password".',
      ],
      computer: "Have a computer? Open Trip Puan there and scan the QR code with LINE on your phone instead. No password needed.",
      later: "Later",
    },
  },
  /** On a computer, always (display only): LINE's screen leads with the QR code. */
  desktop: {
    qr: "LINE will show a QR code. Scan it with the LINE app on your phone.",
    qrHow: "If you see the email form first, choose QR code login under it.",
    button: "Sign in with LINE",
    orPassword: "Or type your LINE email and password on that page.",
  },
  /** Under the no-password sheet and the desktop panel (confirmed by security). */
  safety: "Type them only on LINE's own page (access.line.me). Trip Puan never sees or keeps them.",
  /** Back from LINE, signed in: the banner over the form. */
  done: {
    promptpay: "Confirmed. You can change it in the next 10 minutes.",
    myPromptPay: "Confirmed. You can change it in the next 10 minutes.",
    deleteAccount: "Confirmed. You can delete your account in the next 10 minutes.",
  },
} as const satisfies Strings["reauth"];
