// Advances (SUC-22): a Member pays a trip cost with their own money and records it. Once the Money
// holder approves it (ADR 0009 section 5), the Pool wallet owes that Member the amount: cleared at the
// Settlement, or paid back earlier by the Money holder.
// Thai terms: สำรองจ่าย (Advance), กองกลาง (Pool wallet), คนถือเงิน (Money holder), คนสร้างทริป (Trip creator),
// ยอด (Balance), เคลียร์เงิน (Settlement), บันทึกกองกลาง (Pool log), ประวัติการแก้ไข (Change history),
// ใบเสร็จ (Receipt), หาร (split). "กองกลางติดเงิน{name}" says the Pool wallet owes them.
import type { Strings } from "@/strings";

export const advances = {
  name: "Advance",
  viewer: "{name} (you)",
  /** One generic line for `failed`. */
  failed: "Couldn't save. Try again.",
  /** `closed`: the Trip was Closed while the sheet was open. */
  closed: "This Trip is Closed. Money records can't be added, edited or deleted.",
  /** `forbidden`: approved meanwhile (the payer can't change it now), or the viewer lost the role. */
  forbidden: "You can't do this anymore. Only the person holding the Trip's money now can approve an Advance or change an approved one.",

  /**
   * `invalid` / `version` / `changed`: someone edited it, decided it or recorded a pay-back after this
   * screen was opened. Nothing was saved; the person sees the latest before trying again.
   */
  changed: {
    title: "Someone changed this Advance before you",
    body: "Someone edited, decided or paid back this Advance after you opened it. What you just did wasn't saved. Load the latest, check it, then do it again.",
    action: "Load the latest",
  },

  /** One word per state, always beside its icon: never colour alone. */
  status: {
    pending: "Waiting for approval",
    approved: "Approved",
    partlyPaidBack: "Partly paid back",
    paidBack: "Paid back",
    rejected: "Not approved",
  },
  /** In place of `status.pending`, on a waiting Advance that nobody can approve (designer, Jira SUC-84 12360). */
  cantApprove: "Can't be approved",

  /** The "who paid" switch, first in both sheets for the Trip creator and the Money holder. */
  paidBySwitch: {
    label: "Who paid",
    pool: "Paid from the Pool wallet",
    own: "I paid with my own money",
  },

  paidFrom: {
    label: "Paid from",
    pool: "Pool wallet",
    own: "Own money",
    poolSub: "Leaves the Pool wallet now",
    ownSubBefore: "The Pool wallet owes you. Take it back until the Settlement starts",
    ownSubAfter: "The Pool wallet owes you. It's paid back in the Settlement",
  },

  form: {
    titleNew: "Record Advance",
    titleEdit: "Edit Advance",
    paidBy: "Paid by",
    ownMoney: "Own money",
    titlePlaceholder: "e.g. Ice",
    /** {holder}: the Money holder, who approves it (designer, Jira SUC-84 12289). */
    help: "Counts once {holder} (Money holder) approves it. Then the Pool wallet owes you this amount, paid back at the Settlement.",
    /** A Trip with no Trip account yet: {creator}, the Trip creator, holds the money for now (designer, Jira SUC-84 12353). */
    helpCreatorForNow: "Counts once {creator} (the Trip creator, holding the money for now) approves it. The Pool wallet then owes you this amount and pays it back at the Settlement.",
    /** Editing a rejected Advance sends it back to be approved. */
    editRejected: "Fix it based on the reason, then save. It goes back for approval.",
    /** The Money holder edits an approved Advance. */
    editApproved: "Already approved. Your edit changes {name}'s Balance and the Balances of everyone splitting it right away.",
    footnoteNew: "Everyone in the Trip sees this Advance. It doesn't count until it's approved.",
    footnoteEdit: "Edits show in the Change history, which everyone can see.",
    submitNew: "Send for approval",
    submitEdit: "Save changes",
    titleOwn: "Add expense",
    submitOwn: "Save expense",
    footnoteOwn: "Everyone in the Trip sees this, with the amount, Receipt and Change history. If you attach no Receipt, everyone sees that there is none.",
    ownNote: {
      title: "Counts right away, no approval",
      bodyBefore: "The Pool wallet will owe you {amount}. Take it back from the Pool wallet until the Settlement starts. The rest is paid back in the Settlement.",
      bodyAfter: "The Pool wallet will owe you {amount}. The Settlement has started, so it's paid back in the Settlement.",
      bodyNoAmount: "The Pool wallet will owe you the amount you enter.",
    },
    holderRefused: "This can't be saved as an Advance, because you hold the Trip's money now. Choose Paid from “Own money” instead.",
    submitResend: "Save and resend",
  },

  row: {
    /** "Advance · Beam · Split 6 ways". */
    paidBy: "Advance · {name}",
    split: "Split {count} {count|way|ways}",
  },

  detail: {
    title: "Advance",
    /** "Advance · Drinks". */
    kind: "Advance · {category}",
    explain: {
      /** {holder}: the Money holder, who approves it (designer, Jira SUC-84 12289). */
      pending: "Not counted in anyone's Balance yet. Waiting for {holder} (Money holder) to approve.",
      /** A Trip with no Trip account yet: {creator}, the Trip creator, holds the money for now (designer, Jira SUC-84 12353). */
      pendingCreatorForNow: "Not counted for anyone yet. Waiting for {creator} (the Trip creator, holding the money for now) to approve.",
      /** The payer's own. {approvers}: the approver's name. */
      pendingMine: "Not counted yet. Waiting for {approvers} to approve. You can edit or delete it until then.",
      /**
       * The payer holds the Trip's money now, so nobody can approve it (designer, Jira SUC-84 12360: the
       * first sentence of each line; the rest names the own-money path and arrives with it).
       */
      pendingPayerHoldsMoney: "Not counted for anyone yet, and nobody can approve it, because {payer} holds the Trip's money now.",
      pendingMinePayerHoldsMoney: "This Advance can't be approved, because you hold the Trip's money now.",
      approved: "The Pool wallet owes {name} {amount}, paid back at the Settlement.",
      partlyPaidBack: "{paid} paid back. The Pool wallet still owes {name} {left}, paid back at the Settlement.",
      paidBack: "{name} is paid back in full. Nothing left for the Settlement.",
      rejected: "Not counted in anyone's Balance.",
      rejectedMine: "Not counted in anyone's Balance. Fix it based on the reason and send it again, or delete it.",
    },
    /** The approver's words, on a rejected Advance: the payer, the Trip creator and the Money holder see it. */
    reasonFrom: "Reason from {name}",
    paidBy: "Paid by",
    /** "Beam · Own money". */
    paidByValue: "{name} · Own money",
    recordedAt: "Recorded",
    approvedBy: "Approved by",
    rejectedBy: "Not approved by",
    /** "Prae · 4 Apr, 12:40". */
    byValue: "{name} · {time}",
    spentOn: "Date paid",
    category: "Category",
    split: "Split with",
    splitAll: "Everyone ({count})",
    nameSeparator: ", ",
    perPerson: "Per person",
    note: "Note",
    shares: "Each person's share",
    /** Pending or rejected: the shares are what it will be, not what counts. */
    sharesNotCounted: "Not counted yet. Comes off each person's Balance once approved.",
    noReceipt: {
      others: "No Receipt · {name} hasn't attached one. This cost already counts.",
      mine: "No Receipt · everyone in the Trip can see this cost has none. You can attach one any time.",
    },
    ownMoneyPill: "Own money",
    ownMoneyExplain: "{name} paid this with their own money while holding the Trip's money, so it counts at once with no approval. The Pool wallet owes {name} {amount}.",
    ownMoneyLocked: "Only {name}, who holds the Trip's money, can edit or delete this.",
    ownMoneyLockedManagers: "Only the current Money holder and the Trip creator can edit or delete this.",
    ownMoneyLockedHolder: "Only the current Money holder can edit or delete this.",
    ownMoneyLockedMine: "You no longer hold the Trip's money, so you can't edit or delete this yourself. The current Money holder can.",
    history: "See this item's Change history",

    decide: {
      title: "Approve this Advance",
      help: "Check the Receipt and who's splitting first. Approving adds {amount} to {name}'s Balance.",
      reject: "Decline",
    },

    paybacks: "Paid back before Settlement",
    /** "Prae paid back · Transfer" */
    paybackBy: "{name} paid back · {method}",
    /** The same, while how it was paid back isn't stored (dev, for the designer to check). */
    paybackByName: "{name} paid back",
    /** SUC-84 (designer, PR #294 comment 7454903838). */
    takenLocked: "{taken} already taken back. You can't delete this or lower it below that.",
    takeBackBy: "{name} took it back from the Pool wallet",
    ownMoneyTakenPart: "{name} took {paid} back from the Pool wallet. It still owes {name} {left}.",
    ownMoneyTakenAll: "{name} took all of it back from the Pool wallet. Nothing is left to pay back in the Settlement.",
    payBack: "Pay {name} back now",
    payBackHelp: "No rush. If you don't pay back now, it's paid back at the Settlement.",

    manage: {
      title: "Manage this Advance",
      edit: "Edit Advance",
      delete: "Delete Advance",
      deleteSub: "No longer counts in anyone's Balance",
    },
  },

  /**
   * The payer's own Advances: a Trip home section (every Member, the way in to record one) and its
   * full list. Rows that need them come first: rejected, then waiting.
   */
  mine: {
    title: "My Advances",
    all: "See all",
    empty: "Paid for a Trip cost with your own money? Record it here and the Pool wallet pays you back.",
    emptyClosed: "You have no Advances in this Trip.",
    add: "Record Advance",
  },

  /** S14 Approvals: the Advances section and its cards. */
  queue: {
    title: "Advances to approve ({count})",
    /** "Beam · Drinks". */
    who: "{name} · {category}",
    recorded: "Recorded {time}",
    noReceipt: "No Receipt attached",
    noReceiptHelp: "Ask {name} to attach a Receipt photo, or waive the Receipt on this item's page.",
    /** No photo, but the Trip creator or Money holder waived it: it can be approved. */
    waived: "Receipt waived",
    /** On the Trip home's "Waiting for approval" block. */
    homeRow: "{name}'s Advance",
  },

  approve: {
    submit: "Approve",
    saving: "Approving…",
    /** In place of the approve button: no Receipt and no waiver yet. Reject still works. */
    needsReceipt: "You can approve once there's a Receipt photo or the Receipt is waived.",
    /** `receipt` / `receipt-required`: the Receipt was removed or the waiver undone meanwhile. */
    receiptRequired: "Can't approve yet. This item has no Receipt photo and it isn't waived.",
  },

  reject: {
    title: "Decline Advance",
    picksLabel: "Common reasons",
    /** Short label, then the full sentence it puts in the field. */
    picks: [
      ["No Receipt", "I can't see a Receipt yet. Attach a photo of it, then send it for approval again."],
      ["Wrong amount", "The amount doesn't match the Receipt. Fix the amount, then send it for approval again."],
      ["Wrong people", "The people splitting it aren't right. Fix the list, then send it for approval again."],
      ["Duplicate", "This is already recorded. You can delete this one."],
    ],
    label: "Reason (required)",
    placeholder: "Tell {name} why you're declining and what to fix",
    help: "{name} sees this message in the app. Others only see that it wasn't approved.",
    preview: "{name} will see this",
    cancel: "Cancel",
    submit: "Decline and send reason",
    saving: "Sending…",
    issues: {
      reason: {
        required: "Add a reason so they know what to fix",
        too_long: "Reason's too long. Keep it to 200 characters.",
      },
      other: "Check this field again",
    },
  },

  /** The Money holder pays an approved Advance back before the Settlement. */
  payBack: {
    title: "Pay {name} back",
    owed: "Pool wallet owes {name}",
    amountLabel: "Pay back",
    statusHint: "Enter what you actually sent or handed over",
    statusFull: "Paid in full. Nothing left for the Settlement.",
    statusPart: "Part paid · the other {left} gets paid back at the Settlement",
    statusOver: "More than the Pool wallet owes ({owed}). Enter that or less.",
    methodLabel: "Paid back by",
    transfer: "Transfer",
    cash: "Cash",
    dateLabel: "Date paid back",
    noteLabel: "Note (optional)",
    footnote: "Everyone in the Trip sees this in the Pool log as money out.",
    submit: "Record {amount} paid back",
    submitPlain: "Record payback",
    saving: "Saving…",
    errorSummary: "Fix {count} {count|field|fields} to save",
    issues: {
      amount: {
        required: "Enter the amount paid back",
        invalid: "Use numbers only, e.g. 800",
        too_small: "Enter more than ฿0",
        too_big: "Can't pay back more than the Pool wallet owes",
      },
      paidOn: {
        required: "Pick the date paid back",
        invalid: "Pick a date from the calendar",
        future: "The date can't be after today",
      },
      method: {
        required: "Pick how it was paid back",
      },
      note: {
        too_long: "Note's too long. Keep it to 200 characters.",
      },
      other: "Check this field again",
    },
  },

  delete: {
    title: "Delete Advance “{title}”?",
    /** Pending or rejected: nothing counted yet. */
    bodyNotCounted: "It isn't counted in anyone's Balance yet. You can still see it in the Change history.",
    /** Approved: {name} is the payer. */
    bodyCounted: "{name}'s Balance drops by {amount}, and the Balances of everyone splitting it change. You can still see it in the Change history.",
    confirm: "Delete Advance",
    cancel: "Cancel",
    close: "Close",
    deleting: "Deleting…",
  },

  /** One-time toasts after a Server Action redirects. Names come from the records, never the query. */
  toast: {
    sent: "Sent for approval",
    edited: "Changes saved",
    resent: "Sent for approval again",
    deleted: "Advance deleted",
    approved: "Approved. The Pool wallet owes {name} {amount}",
    rejected: "Reason sent to {name}",
    paidBack: "Saved. Paid {name} back {amount}",
  },
} as const satisfies Strings["advances"];
