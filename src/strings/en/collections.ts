// Collections (SUC-10): New Collection (S07), Collection detail (S08) and recording a payment by hand.
// Words (PM, 5 Dec 2026):
// - A Collection is รอบเก็บเงิน as a noun ("ลบรอบเก็บเงินนี้"); "เก็บเงินรอบที่ 1" is only its default name.
// - ยอด means a Balance only. Collection amounts are ต้องจ่าย, จ่ายแล้ว, จำนวน or เงิน.
// - The Money holder tag is "แพร · คนถือเงิน" in a list row's title, and "แพร (คนถือเงิน)" inside a sentence.
import type { Strings } from "@/strings";

export const collections = {
  defaultName: "Collection {number}",
  /** One generic line for `{ ok: false, error: "failed" | "forbidden" }`. */
  failed: "Couldn't save. Try again.",
  /** The Trip home toast after a Collection is deleted (`?deleted=<number>`). */
  deleted: "Collection {number} deleted",
  /** SUC-109: the Trip home toast after a monthly plan is stopped (`?planStopped=<count>`). */
  planStopped: "Plan stopped: {count} later {count|round|rounds} removed",
  planStoppedNone: "No round could be removed: someone has already paid ahead.",

  /** S08 created: the message LINE's share screen pre-fills. Never a Balance. */
  share: {
    button: "Share in group",
    /** No amount (SUC-77): the pay link shows each Member their own. */
    text: "{name}\nDue {date}\nTap to pay: {url}",
  },

  new: {
    title: "Start a Collection",
    amountLabel: "Amount per person",
    amountHelp: "Everyone pays the same. Change it per person below.",
    total: "{amount} total from {count} {count|person|people}",
    perMember: "Set amounts per person",
    perMemberChanged: "{count} changed",
    perMemberHelp: "Leave blank to pay the same as everyone · Enter 0 if this person doesn't pay",
    /** Screen readers only, before the Member's name: "Amount for Ton". */
    memberAmountLabel: "Amount for",
    dueLabel: "Due date",
    dueHelp: "The bot reminds anyone who hasn't paid before this day.",
    nameLabel: "Collection name (optional)",
    nameHelp: "Leave blank to use {name}. This name shows in the LINE group too, so don't put a person's name in it.",
    submit: "Start a Collection",
    saving: "Saving…",
    errorSummary: "Fix {count} {count|field|fields} to start the Collection",
    /** The Shortfall prompt (`?topUp=1`): the amount is prefilled with the Shortfall per Member. */
    topUp: "Collect more to cover the {amount} Shortfall",
    /** ADR 0012: one Collection, or the same amount on the same day every month. */
    repeat: {
      label: "How often",
      once: "Once",
      weekly: "Every week",
      monthly: "Every month",
    },
    monthly: {
      amountLabel: "Amount per person each month",
      dueLabel: "First due date",
      dueHelp: "Same day every month. A month without that day uses its last day · The bot reminds before each due date.",
      untilLabel: "Collect until (optional)",
      targetLabel: "Stop when each person has paid (optional)",
      stopHelp: "Fill in at least one. With both, it stops at whichever comes first.",
      /** The live plan under the fields: how many, the last due date, and the last month's amount. */
      plan: "{count} {count|Collection|Collections}, the last on {date}",
      planLastSmaller: "{count} {count|Collection|Collections}, the last on {date} for {amount}",
      nameHelp: "Each round's name ends in 1/{count}, 2/{count}… · Leave blank to use {name}. This name shows in the LINE group too, so don't put a person's name in it.",
      submit: "Start collecting monthly",
      /** The plan's name when none is typed; each month adds " 1/6" and so on. */
      defaultName: "Monthly savings",
      /** SUC-111: the same fields for a weekly plan. Weekly rounds get one reminder, the day before. */
      weeklyAmountLabel: "Amount per person each week",
      weeklyDueHelp: "Same day every week · The bot reminds the day before each due date.",
      weeklySubmit: "Start collecting weekly",
      weeklyDefaultName: "Weekly savings",
    },
    issues: {
      amount: {
        required: "Enter an amount per person",
        invalid: "Use numbers, like 1,500",
        too_small: "Enter more than ฿0",
      },
      dueDate: {
        required: "Pick a due date",
        invalid: "Pick a day from the calendar",
        past: "The due date must be today or later",
      },
      memberAmount: {
        invalid: "Use numbers, or 0 if they don't pay",
      },
      name: {
        too_long: "Name's too long. Make it shorter.",
      },
      untilDate: {
        invalid: "Pick a day from the calendar",
        before_first: "The last date can't be before the first due date",
      },
      target: {
        invalid: "Use numbers, like 6,000",
        too_small: "Enter more than ฿0",
      },
      stop: {
        required: "Add a last date, or an amount to reach",
        too_many: "24 rounds at most. Pick an earlier date or a bigger amount each round.",
        too_big: "Too much to save at once. Use fewer rounds, or fewer changed amounts.",
        too_many_plans: "This Trip already has 3 repeating plans running. Stop one before you make another.",
      },
      other: "Check this field again",
    },
  },

  detail: {
    perMember: "{amount} each",
    tripEndedNoPay: "This Trip is closed or archived, so you can't pay in the app.",
    due: "Due {date}",
    collected: "of {total} in the Pool wallet · {paid} of {count} paid",
    /** The progress bar's name: it measures money, so it says money (the people count is in `collected`). */
    progress: "{amount} of {total} in the Pool wallet",
    overdueTitle: "{days} {days|day|days} overdue",
    /** Due today or the server sent no day count. */
    overdueTitleToday: "Overdue",
    overdueBody: "Due {date} · {count} still to pay",
    createdTitle: "Collection {number} started",
    createdBody: "Share it in the LINE group so everyone sees what to pay and can tap to pay. It's sent in your name.",
    sections: {
      unpaid: "Not paid ({count})",
      partial: "Part paid ({count})",
      waiting: "Checking Slip ({count})",
      paid: "Paid ({count})",
      exempt: "Nothing to pay ({count})",
    },
    sub: {
      unpaid: "No Slip yet",
      unpaidOwes: "To pay {amount}",
      overdue: "Overdue",
      overdueOwes: "To pay {amount} · Overdue",
      waiting: "Slip sent, waiting for the Money holder",
      received: "Received {amount}",
      slip: "Slip confirmed {date}",
      manual: "{name} recorded it {date}",
      /** SUC-106: Paid more. On a paid row it follows how it was paid; on a row lowered to ฿0 it stands alone. */
      over: "Paid {amount} extra · counted back in the Settlement",
    },
    method: {
      transfer: "Transfer",
      cash: "Cash",
    },
    pill: {
      owes: "To pay {amount}",
      left: "{amount} left",
      waiting: "Checking Slip",
      paid: "Paid",
    },
    viewer: "{name} (you)",
    moneyHolder: "{name} · Money holder",
    record: "Record",
    recordFor: "Record that {name} paid",
    /** The viewer's own pay button (S08 → S09). */
    pay: "Pay {amount}",
    /** The viewer's own Slip waits for the Money holder (S08 → S10). */
    viewSlip: "View sent Slip",
    holderPendingTitle: "Waiting for the new Money holder to accept",
    holderPendingBody: "Payments can't be recorded until then.",
    /** SUC-56 M5: the Settlement has started, so no payment is recorded by hand (the record buttons are gone). */
    settlingTitle: "The Settlement has started, so no more payments can be recorded",
    settlingBody: "Send the transfers listed on the Settlement page instead.",
    /** S08 manage: the Trip creator or Money holder, at the end of the screen. */
    manage: {
      title: "Manage this Collection",
      edit: "Edit name and due date",
      /** SUC-106: the Trip creator only, before the Settlement. */
      lower: "Lower the amount",
      lowerSub: "For everyone or one person · it can't go up",
      delete: "Delete this Collection",
      deleteOk: "You can delete it: nobody has paid yet.",
      deleteBlocked: "Can't delete it: someone has paid or sent a Slip.",
      /** SUC-109: the Trip creator only, on a month of a monthly plan that still has months to come. */
      stopPlan: "Stop this plan",
      stopPlanSub: "Removes the {count} later {count|round|rounds} nobody has paid",
    },
  },

  /** S08 edit sheet: name and due date only. Amounts are fixed once the Collection has started. */
  edit: {
    title: "Edit Collection {number}",
    nameLabel: "Collection name (optional)",
    nameHelp: "Leave blank to use {name}. This name shows in the LINE group too, so don't put a person's name in it.",
    dueLabel: "Due date",
    dueHelp: "The bot reminds anyone who hasn't paid before this day.",
    /** SUC-106: why the amounts are not here, by who looks. The Settlement started wins over the others. */
    amountsFixed: {
      creator: "You can lower the amount with “Lower the amount” on the Collection's page.",
      holder: "Only the Trip creator can lower the amount.",
      settling: "Amounts can't change because the Settlement has started.",
    },
    history: "Edits show in the Change history, which everyone can see.",
    submit: "Save changes",
    saving: "Saving…",
    errorSummary: "Fix {count} {count|field|fields} to save",
    issues: {
      name: {
        too_long: "Name's too long. Make it shorter.",
      },
      dueDate: {
        required: "Pick a due date",
        invalid: "Pick a day from the calendar",
        past: "The due date must be today or later",
      },
      other: "Check this field again",
    },
  },

  /** SUC-106 (ADR 0011): the Trip creator lowers what is asked, for everyone or one Member. Never raises it. */
  lower: {
    title: "Lower the amount",
    /** The first line: which Collection, and what it asks each person now (left out when amounts differ per person). */
    context: "{collection} · now {old} each",
    contextPlain: "{collection}",
    scopeLabel: "Lower it for",
    scopeAll: "Everyone",
    scopeOne: "One person",
    allLabel: "New amount each",
    allHelp: "Now {old} · enter less than this",
    /** Counts only, never names. */
    summary: {
      total: "Total to collect {old} → {new}",
      extra: "{count} {count|person|people} already paid, will be {extra} over each · counted back in the Settlement",
      extraVaries: "{count} {count|person|people} already paid, will be over · counted back in the Settlement",
      kept: "{count} {count|person|people} set at or below this already, unchanged",
      member: "{name} paid {paid}, so {extra} over · counted back in the Settlement",
    },
    pickLabel: "Who to lower it for",
    memberOwes: "To pay {amount}",
    memberPaid: "Paid {amount}",
    memberPaidLeft: "Paid {paid} · {left} left",
    memberLabel: "New amount for {name}",
    memberHelp: "Now {owed} to pay · enter 0 if they don't pay this time",
    submit: "Lower the amount",
    saving: "Saving…",
    noRaise: "Once lowered, it can't go back up. To collect more, start a new Collection.",
    history: "The change shows in the Change history, which everyone can see. No message goes to the LINE group.",
    errorSummary: "Fix {count} {count|field|fields} to save",
    errors: {
      empty: "Enter the new amount",
      notNumber: "Enter a number, e.g. 3,000",
      tooSmallAll: "Enter an amount above ฿0",
      tooSmallOne: "Enter 0 or more",
      notLower: "Enter less than {old} (it can only go down)",
      noMember: "Choose a person",
      amountChanged: "This Collection's amount just changed. Check the new amount and try again.",
      settlementStarted: "The Settlement has started, so the amount can't be lowered.",
    },
    /** The S08 toast after saving (`?lowered=`). */
    done: {
      all: "Lowered to {new} each",
      one: "Lowered {name}'s amount to {new}",
      zero: "{name} doesn't pay this time now",
    },
  },

  /** S08 delete: the confirm step. Only while nobody has paid or sent a Slip. */
  delete: {
    title: "Delete Collection {number}?",
    body: "Nobody has paid yet. Deleting removes it from the Trip, but it stays in the Change history.",
    confirm: "Delete Collection",
    cancel: "Cancel",
    close: "Close",
    deleting: "Deleting…",
    /** Someone paid or sent a Slip after the sheet opened. */
    forbidden: "Can't delete it now: someone has paid or sent a Slip.",
  },

  /** SUC-109 (ADR 0012): stop a monthly plan. The Trip creator only. */
  stopPlan: {
    title: "Stop this plan?",
    body: "Later rounds nobody has paid or sent a Slip for are removed ({count} at most). Rounds already due, or that someone paid, stay as they are, and everything stays in the Change history.",
    confirm: "Stop the plan",
    cancel: "Cancel",
    stopping: "Stopping…",
  },

  record: {
    title: "Record a Payment",
    owes: "To pay",
    amountLabel: "Received",
    statusPaid: "Full amount. {name} will show as Paid.",
    statusOver: "Full amount. {name} will show as Paid · {amount} extra goes to {name}'s Balance",
    statusPartial: "Less than {owed}, so Part paid · {name} will have {left} left",
    statusHint: "Enter the amount received, like 5,000",
    methodLabel: "How did they pay?",
    transfer: "Bank transfer",
    transferTo: "Transfer to {name}'s account",
    cash: "Cash",
    dateLabel: "Date received",
    noteLabel: "Note (optional)",
    footnote: "Everyone in the Trip sees that you recorded this. It shows in the Pool log as money in.",
    submit: "Record {amount} from {name}",
    submitPlain: "Record Payment",
    saving: "Saving…",
    errorSummary: "Fix {count} {count|field|fields} to save",
    done: "Recorded: {name} paid {amount}",
    doneLeft: "Recorded: {name} paid {amount}, {left} left",
    issues: {
      amount: {
        required: "Enter the amount received",
        invalid: "Use numbers, like 5,000",
        too_small: "Enter more than ฿0",
        settling: "The Settlement has started, so no more payments can be recorded. Send the transfers listed on the Settlement page instead.",
      },
      receivedDate: {
        invalid: "Pick a day from the calendar",
        future: "The date received must be today or earlier",
      },
      method: {
        required: "Pick how they paid",
      },
      note: {
        too_big: "Note's too long. Use 200 characters or fewer.",
      },
      other: "Check this field again",
    },
  },
} as const satisfies Strings["collections"];
