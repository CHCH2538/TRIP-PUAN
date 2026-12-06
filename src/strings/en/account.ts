// The account page (S18, SUC-54, PDPA): the signed-in person's profile from LINE, their language, their
// PromptPay, a download of their own data, and deleting their account. Deleting never changes anyone's
// money: in every Trip the person becomes a Left member under a neutral name, their LINE ID, picture
// and PromptPay go, and the records the others rely on stay. A Trip creator or Money holder of a Trip
// that isn't Closed is told what to do first. Calm words: it's their right, not an alarm.
import type { Strings } from "@/strings";
import { DELETE_PHRASES } from "../delete-phrases";

export const account = {
  title: "Account",

  profile: {
    /** Under the LINE display name. */
    sub: "Signed in with LINE",
    note: "Change your name or picture in the LINE app",
  },

  language: "Language",

  /** The section over the My PromptPay row (the row's title is myPromptPay.row.title). */
  settlement: "Settlement",
  promptPaySub: "For getting paid at Settlement, in all your Trips",

  /** The section and row sub for /account/claude (SUC-29). The row's title is claudeConnection.settings.title. */
  claude: {
    title: "AI apps",
    sub: "See or disconnect your connected AI apps",
  },

  data: {
    title: "My data",
    lead: "One JSON file with your profile, the Trips you're in and the records you made.",
    download: "Download my data",
    /** SUC-94, inside LINE only, above the button from the start: what the file holds, before the share sheet opens. */
    shareWarning: "This file has your LINE user ID and your full receiving account numbers. Save it to your phone. Don't send it to a chat.",
    // SUC-81, inside LINE only: its browser saves no file, so the file goes to the phone's share sheet.
    preparing: "Getting your file ready…",
    /** The share sheet didn't open by itself (or was closed): the file is kept for the next press. */
    ready: "Your file is ready. Tap Download again to save it.",
    failed: "Couldn't download. Try again.",
    /** This phone can't hand a file to the share sheet from LINE: why, and what to do. */
    lineCantSave: "LINE can't save this file. Open this page in your phone's browser, sign in, then tap Download again.",
    openInBrowser: "Open in browser",
  },

  /** The quiet way in, at the foot of the page. The danger style waits for the confirm. */
  deleteLink: "Delete account",
  deleteHelp: "Removes your name, picture and PromptPay from Trip Puan. The money in your Trips stays.",

  /**
   * The name a deleted person shows under, in every Trip they were in (Members, Pool log, Settlement,
   * Change history). Dev uses this in place of their name.
   */
  formerMember: "Former member",

  /** A Trip that isn't Closed still needs this person: what to do first, per Trip. */
  blocked: {
    title: "Can't delete your account yet",
    lead: "A Trip that isn't Closed needs its Trip creator and Money holder. Sort these out first, then come back.",
    /** Who they are in the Trip, before "·" and what to do. */
    role: {
      creator: "You're the Trip creator",
      holder: "You're the Money holder",
      both: "You're the Trip creator and Money holder",
    },
    /**
     * What to do first, chosen by the server for each Trip. There is always a way: the Trip creator can
     * always delete the Trip (no handover of the Trip creator exists), and only the Trip creator closes,
     * brings back or deletes a Trip or changes its Money holder.
     */
    todo: {
      /** Trip creator, Settling phase. */
      close: "Close the Trip, or delete it",
      /** Trip creator, before the Settling phase: a Trip closes only then. */
      closeLater: "Close it once settling starts, or delete it now",
      /** Trip creator, archived Trip. */
      unarchive: "Bring the Trip back and close it, or delete it",
      /** Money holder, before any money moved: the holder can still change. */
      handOver: "Ask the Trip creator to change the Money holder, or to close or delete the Trip",
      /** Money holder once money moved, or the Trip is archived. */
      askCreator: "Ask the Trip creator to close or delete the Trip",
    },
    /** Not "Close": it would read as "close the Trip". */
    ok: "OK",
  },

  confirm: {
    title: "Delete your account for good?",
    lead: "You can't undo this. Here's what happens:",
    money: "Money and records in every Trip stay. No one else's Balance changes.",
    left: "You become a Left member in every Trip, shown as “{name}”",
    removed: "Your LINE ID, profile picture and PromptPay are removed",
    signOut: "You're signed out right away",
    keepFirst: "Want a copy? Cancel, then download your data first.",
    /** Typed to confirm. Either language's phrase is accepted (matchesDeletePhrase). */
    phrase: DELETE_PHRASES.en,
    /** The quotes are part of the label; the phrase is typed without them. */
    field: "Type “{phrase}” to confirm",
    fieldHelp: "You can delete once it matches",
    mismatch: "That doesn't match yet",
    submit: "Delete account",
    pending: "Deleting…",
    cancel: "Cancel",
    failed: "Couldn't delete your account. Try again.",
    /** The server found a blocking Trip after the sheet opened. */
    blockedLate: "While this was open, a Trip started to need you. Your account wasn't deleted. Load the latest to see what to do first.",
    /** The button under it: loads the sheet's list of blocking Trips. */
    blockedLateAction: "Load the latest",
  },

  /** After the delete: signed out, the whole screen. */
  deleted: {
    title: "Account deleted",
    body: "The Trips you were in keep their records for the other Members.",
    action: "Go to sign in",
  },
} as const satisfies Strings["account"];
