// The bot's replies to a Slip sent in LINE (SUC-17), from docs/design/bot-replies-v1.html entry D.
// Wording follows the in-app Slip screens (slip.ts, SUC-12). ADR 0001: the bot only says what the
// Slip's QR can show (that it was not used before); it never says the amount or account matches.
// Group replies carry no amounts. Replies to someone the bot can't place in the Trip stay generic:
// no Trip name, no Member names, no amounts (dev-lead rule, 5 Dec 2026).
import type { Strings } from "@/strings";

export const botSlip = {
  brand: "Trip Puan",
  kicker: "Trip Puan · {name}",
  /** Used when the bot can't tell whose Money holder it is. */
  holder: "the Money holder",
  /** The keyword quick reply: sends "สถานะ" (SUC-18 answers it). */
  status: "Status",
  openInApp: "Open in app",
  openApp: "Open the app",
  signIn: "Sign in",
  noResend: "No need to resend",

  // 1. Received: the Slip is with the Money holder
  received: {
    alt: "Slip sent to {holder} · {collection}: to pay {amount} · Waiting for {holder} to check. See the result in the app or type “status”. No need to resend.",
    title: "Slip sent to {holder}",
    pill: "Waiting for {holder}",
    kvCollection: "Collection",
    kvOwed: "To pay",
    body: "{holder} will check their bank, then confirm. See the result in the app or type “status”.",
    unchecked: "Couldn't read the QR in this Slip, so {holder} will see it hasn't been checked for reuse.",
  },
  receivedGroup: {
    alt: "Slip sent to the Money holder · {collection} · Waiting for the Money holder to check. No need to resend.",
    title: "Slip sent to the Money holder",
    body: "Waiting for the Money holder to check. No need to resend. See the result in the app.",
  },

  // 2. Which Collection (1:1 only; the group gets a pointer to the app)
  pick: {
    alt: "Which Collection is this Slip for? · {choices} · Pick one and the bot sends it to the Money holder to check",
    title: "Which Collection is this Slip for?",
    lead: "You still owe {count} {count|Collection|Collections}. Pick the one this Slip pays, and the bot sends it to the Money holder to check.",
    due: "Due {date}",
    /** A quick reply label, at most 20 characters. */
    choice: "Collection {number} · {amount}",
    choiceShort: "Collection {number}",
    /** What the chat shows as the Member's answer. */
    picked: "This Slip is for Collection {number}",
  },
  pickGroup: {
    alt: "Got a Slip. Pick which Collection it's for: {choices}",
    title: "Got a Slip. Which Collection is it for?",
    body: "Whoever sent the Slip picks one, then the Money holder will check it.",
    /** When two labels would read the same: "รอบที่ 1 · 15 ม.ค.". */
    choiceDue: "{label} · {date}",
    button: "Pick in app",
  },

  // The Member owes no open Collection: still queued; once confirmed it counts toward their Balance.
  noOpenCollection: {
    alt: "No Collection to pay right now. Sent to {holder} to look at · If {holder} confirms, it counts toward “My Balance”. No need to resend.",
    title: "No Collection to pay now. Sent to {holder}",
    body: "If {holder} confirms, it counts toward “My Balance”. See the result in the app or type “status”.",
  },
  // Group replies (SUC-77) name nobody: the sender is "คนส่งสลิป" and the Money holder "คนถือเงิน".
  noOpenCollectionGroup: {
    alt: "Slip sent to the Money holder · No Collection to pay right now, so the Money holder will take a look",
    title: "Slip sent to the Money holder",
    body: "No Collection to pay right now, so the Money holder will take a look. No need to resend.",
  },

  // 3. QR unreadable (1:1 only; in a group an unreadable image is ignored)
  unreadable: {
    alt: "Couldn't read the QR in this Slip · Send a new photo with the QR clear, or ask {holder} to check it",
    title: "Couldn't read the QR",
    body: "Try a new photo of the Slip, with the whole QR clear.",
    anyway: "Or ask {holder} to check it, but the bot can't tell if this Slip was used before.",
    pickAgain: "Pick new photo",
    retake: "Retake",
    sendAnyway: "Ask {holder}",
  },

  // 4. Already used. The group hears "ส่งไปแล้ว", never "ใช้ซ้ำ"; another Trip is never named.
  used: {
    alt: "This Slip was used on {date} ({collection}). It can't be used again.",
    altElsewhere: "This Slip was used for another Trip. It can't be used again.",
    title: "This Slip was already used",
    kvWhen: "Used on",
    kvFor: "Used for",
    elsewhere: "Another Trip",
    body: "It can't be used again. If you made another transfer, send that transfer's Slip.",
  },
  usedGroup: {
    alt: "This Slip was sent on {date} ({collection}). No need to resend.",
    altElsewhere: "This Slip was already used. It can't be sent again.",
    title: "This Slip was already sent",
    titleElsewhere: "This Slip was already used",
    kvWhen: "Sent on",
    body: "No need to resend. If you made another transfer, send that transfer's Slip.",
  },

  // 5. The bot can't place the sender. Generic: no Trip, no names, no amounts.
  /** Unlinked group: any Slip or keyword (สถานะ, กองกลาง, ยอดของฉัน), so the wording is not Slip-only. */
  notLinked: {
    alt: "This group isn't linked to a Trip, so the bot can't answer here yet. Send Slips or check status in the app, or ask the Trip creator to link the group first.",
    title: "This group isn't linked to a Trip",
    body: "So the bot doesn't know which Trip this group is for. Send Slips or check status in the app instead.",
    /** Followed by bot.join.step1 and step2, so the steps read the same as the in-app link flow. */
    howTo: "Link this group to a Trip first, so the bot can take Slips and answer money questions here.",
    step: "{number}. {text}",
  },
  queuedUnknown: {
    alt: "Got the Slip and sent it to the Money holder · The bot doesn't know who sent it. Sign in once, and it will next time.",
    title: "Got it. Sent to the Money holder",
    pill: "Sender unknown",
    body: "The bot doesn't know the sender yet. The Money holder will work out whose it is.",
    next: "Sign in once, and the bot will know you next time.",
  },
  signInFirst: {
    alt: "The bot doesn't know who you are yet. Sign in once, then send this Slip again.",
    title: "Sign in to send Slips",
    body: "The bot doesn't know who you are yet, so it can't pass this Slip to the Money holder.",
    next: "Sign in with LINE once, then send this Slip again.",
  },
  queuedNotMember: {
    alt: "Got the Slip and sent it to the Money holder · This LINE account isn't in this Trip yet. The Money holder will work out whose it is.",
    title: "Got it. Sent to the Money holder",
    pill: "Not in this Trip yet",
    body: "This LINE account isn't in this Trip yet. The Money holder will work out whose it is.",
    next: "To join the Trip, ask the Trip creator for the Invite link.",
  },
  noTrip: {
    alt: "This LINE account isn't in a Trip yet, so the bot can't pass the Slip to anyone. Ask the Trip creator for the Invite link first.",
    title: "Not in a Trip yet",
    body: "So the bot doesn't know who to send this Slip to.",
    next: "Ask the Trip creator for the Invite link, join the Trip, then send this Slip again.",
  },
  // Refusals, as plain text. too_big and already_waiting reuse the app's slip.issues wording; these two
  // read wrong in a chat (designer, #77).
  refusal: {
    notImage: "Couldn't open this file as a photo. Send a photo of the Slip again.",
    holderChanging: "The Money holder is changing. Wait for the new Money holder to accept, then send the Slip again.",
    /** SUC-56 M4: the Settlement has started, so its transfers are paid instead of sending Slips. */
    settling: "The Settlement has started, so no more Slips. Send the transfers listed on the Settlement page in the app.",
  },
} as const satisfies Strings["botSlip"];
