// Receipts (SUC-21): the photo field in Add expense (S11), the full-screen view, the waiver by the
// Trip creator or Money holder, and the "ขาดใบเสร็จ" mark on rows and on Expense detail (S13).
// Thai terms: ใบเสร็จ (Receipt, never สลิป), ยกเว้น (waive), คนสร้างทริป (Trip creator),
// คนถือเงิน (Money holder), รายจ่ายกองกลาง (Pool expense).
import type { Strings } from "@/strings";

export const receipts = {
  /** The field's label. A Side expense adds "(optional)", as the note field does. */
  label: "Receipt photo",
  labelOptional: "Receipt photo (optional)",

  field: {
    add: "Attach Receipt photo",
    addSub: "Take a photo or pick one from your library",
    /** Pool expense (an Advance too): why it matters, and that it can wait. */
    helpPool: "A Pool expense needs a Receipt photo to be complete. Don't have it now? Attach it later.",
    privacy: "Only Members of this Trip can open the photo.",
    attached: "Photo attached",
    uploading: "Uploading photo…",
    failed: "Couldn't upload the photo",
    failedBody: "The photo isn't attached yet. Try again or pick another one.",
    retry: "Try again",
    replace: "Change photo",
    remove: "Remove photo",
    /** The thumbnail is a button: it opens the full-screen view. */
    view: "View Receipt photo full screen",
    /** Codes dev may return for the picture (ActionIssue path "receipt"). */
    issues: {
      too_big: "Photo's too big. Pick one under 20 MB.",
      not_image: "This file isn't a photo. Pick a Receipt photo.",
      other: "Can't use this photo. Try another one.",
    },
  },

  viewer: {
    title: "Receipt photo",
    /** The image's alt: which expense it belongs to. */
    alt: "Receipt photo for {title}",
    close: "Close Receipt photo",
    failed: "Couldn't load the photo",
    failedBody: "Maybe the connection. The Receipt photo is still saved.",
    /** The button under it: loads the same photo again, in place. */
    failedAction: "Load photo again",
  },

  /** No Receipt and no waiver on a Pool expense: incomplete, said in words. */
  missing: {
    /** On rows (Pool log, lists). Up to four words. */
    pill: "Missing Receipt",
    title: "This item isn't complete",
    body: "A Pool expense needs a Receipt photo, or the Trip creator or Money holder can waive it.",
  },

  waived: {
    /** The line every Member sees on the expense. */
    line: "No Receipt · Waived by {name}",
    when: "Waived {time}",
    undo: "Undo waiver",
    undoing: "Undoing…",
    undoHelp: "If you undo it, this item is missing a Receipt again until a photo is attached.",
    undoFailed: "Couldn't undo. Try again.",
  },

  /** The confirm sheet, Trip creator or Money holder only. */
  waive: {
    open: "Waive Receipt",
    title: "Waive the Receipt for this item?",
    points: [
      "This item counts as complete without a Receipt photo.",
      // SUC-21 has no undo for a waiver: say so before it happens, and what still works.
      "You can't undo the waiver, but a Receipt photo can still be attached later.",
    ],
    /** Above a preview of the waived line. */
    everyone: "Everyone in the Trip will see this on the item",
    confirm: "Waive Receipt",
    pending: "Waiving…",
    cancel: "Cancel",
    close: "Close",
    forbidden: "Only the Trip creator or Money holder can waive a Receipt.",
    failed: "Couldn't waive. Try again.",
    /** Someone attached a Receipt while the sheet was open. */
    attached: "This item has a Receipt photo now. No need to waive.",
  },

  /** The Receipt part of Expense detail (S13). */
  section: {
    title: "Receipt",
    tapToView: "Tap the photo to see it full screen",
    /** A Side expense with no photo: never needed. */
    notNeeded: "This item doesn't need a Receipt.",
    attach: "Attach Receipt photo",
    /** Closes the attach sheet: the photo is already saved on pick. */
    close: "Close",
  },
} as const satisfies Strings["receipts"];
