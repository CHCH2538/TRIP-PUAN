// Send a Slip for a Collection, and see what happened to it (SUC-12). Look: ui-v1 S09 upload and S10.
import type { Strings } from "@/strings";

export const slip = {
  collection: "Collection {number}",
  holder: "{name} (Money holder)",

  // pick (S09 upload, as a screen)
  pickTitle: "Send your Slip",
  payTo: "Transfer to {name} (Money holder)",
  fromGallery: "Choose from photos",
  fromCamera: "Take a photo",
  pickHelp: "Use the full Slip image, with the QR clear",
  privacy: "Only you, the Money holder and the Trip creator can see the Slip.",
  notPaidYet: "Not paid yet? See QR",
  lastRejected: "Your last Slip didn't pass · Reason from {name}",

  // sending (S10 uploading + checking)
  sendingTitle: "Sending Slip",
  sendingBody: "Reading the QR and checking it hasn't been used before. Takes a few seconds.",
  pickedAlt: "Chosen Slip",

  // waiting (S10 sent)
  waitingTitle: "Slip sent to {name}",
  waitingBody:
    "{name} will check the money arrived in their bank app, then confirm. See the result on the Trip page, or type “status” in the chat. No need to pay again.",
  waitingPill: "Checking Slip",
  unchecked: "Couldn't read the Slip's QR. {name} will see that this Slip couldn't be checked for earlier use.",
  sentAlt: "Slip sent for {collection}",

  // confirmed (S10 verified)
  confirmedTitle: "{name} confirmed it",
  confirmedBody: "in the Pool wallet · {time}", // after the amount
  stamp: "Paid",
  statusPaid: "Paid",
  statusPartial: "Part paid · {amount} left",
  payRest: "Pay the rest",

  // rejected (S10 rejected)
  rejectedTitle: "Slip didn't pass",
  rejectedBody: "{name} checked it. This Collection isn't counted as paid yet.",
  /** When no name is known for who rejected it: never the current Money holder's name. */
  rejectedBodyNoName: "This Slip didn't pass the check. This Collection isn't counted as paid yet.",
  reasonNoName: "Reason",
  rejectedAt: "Checked {time}",
  /** The reason's heading when whoever rejected it is no longer the Money holder. */
  reasonFromEarlier: "Reason from {name}",
  // The same transfer can't be sent twice, so a real one rejected by mistake goes through the Money holder.
  rejectedHelp:
    "If you really did transfer, ask {name} to check their bank app and record the amount received in the app. Don't send the same Slip again.",
  sendNew: "Send a new Slip",

  // unreadable (S10 unreadable)
  unreadableTitle: "Couldn't read the Slip's QR",
  unreadableBody:
    "The image may be blurry, or the QR cut off. Try the full Slip image again. If that doesn't work, send it to {name} to check.",
  pickAgain: "Choose again",
  sendAnyway: "Let {name} check it",

  // used (S10 used)
  usedTitle: "This Slip's already been used",
  usedHere: "This Slip was sent to this Trip on {date}. It can't be used again.",
  usedElsewhere: "This Slip has already paid for something. It can't be used again.",
  pickOther: "Choose another Slip",

  // details list
  kvCollection: "Collection",
  kvTo: "Paid to",
  kvStatus: "Status",
  kvSent: "Sent",
  kvSlip: "Slip",

  backToTrip: "Back to Trip",
  retry: "Try again",
  failed: "Couldn't send the Slip",
  failedBody: "Check your internet and try again. No need to transfer again.",
  issues: {
    slip: {
      required: "Choose a Slip image first",
      not_image: "Can't open this file as an image. Choose the Slip image again.",
      too_big: "The image is too big. Try a screenshot of the Slip.",
      already_waiting: "A Slip is already waiting for the Money holder to check",
      settling: "The Settlement has started. Send the transfers listed on the Settlement page.",
      too_many_today: "This Trip has sent as many Slips as it can today. Send it again tomorrow; no need to transfer again.",
    },
    slipId: {
      invalid: "This image timed out. Choose the Slip image again.",
    },
    other: "Couldn't send the Slip. Try again.",
  },
} as const satisfies Strings["slip"];
