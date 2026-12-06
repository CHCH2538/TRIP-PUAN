// Pool log (SUC-14): every movement into and out of the Pool wallet (S12), and the change history.
// Thai terms: บันทึกกองกลาง (Pool log), กองกลาง (Pool wallet), รอบเก็บเงิน (Collection), คนถือเงิน (Money holder),
// รายจ่าย (Pool expense), ประวัติการแก้ไข (Change history). ยอด is the Balance only: a plain amount is จำนวนเงิน or เงิน.
// Spacing: a name placeholder joins the Thai word next to it ("{name}ยืนยันสลิป"), except a name that can
// carry the viewer's "(ฉัน)" ({name} in row.payment, every {actor}): a space keeps the bracket off the verb.
import type { Strings } from "@/strings";

export const poolLog = {
  title: "Pool log",
  viewer: "{name} (you)",

  totals: {
    in: "In",
    out: "Out",
    left: "Left",
    shortfall: "Shortfall",
  },
  historyLink: "Change history",

  search: {
    label: "Search the Pool log",
    placeholder: "Member, Collection or expense",
    submit: "Search",
    clear: "Clear search",
  },

  filters: {
    label: "Filters",
    /** The accessible name of a chip that is on: "Member: Noon, change filter". */
    chosen: "{filter}: {value}, change filter",
    member: { chip: "Member", title: "Filter by Member", all: "Everyone" },
    collection: { chip: "Collection", title: "Filter by Collection", all: "All Collections" },
    date: { chip: "Date", title: "Filter by date", all: "All dates" },
    /** SUC-84: the digest card's window, 20:00 to 20:00 Bangkok. A link chip that is on; one tap clears it. */
    window: { label: "Time window", chip: "{from} 20:00 – {to} 20:00", clear: "Time window: {value}. Tap to clear." },
    /** Stage 2: a row of three link chips; the one that is on is filled and ticked. */
    dir: { label: "Money in or out", all: "All", in: "Money in", out: "Money out" },
    category: { chip: "Category", title: "Filter by category", all: "All categories" },
  },

  match: {
    count: "{count} {count|item|items}",
    in: "In {amount}",
    out: "Out {amount}",
    none: "Nothing found",
    clear: "Clear filters",
  },

  empty: {
    title: "No money in or out yet",
    body: "Money the Money holder confirms as received, and Pool expenses, show up here.",
  },
  noMatch: {
    title: "Nothing matches",
    titleSearch: "Nothing for “{q}”",
    body: "Try clearing the filters or changing your search.",
    /** When only a search is on (no filter chip): nothing to say about filters (C-12). */
    bodySearch: "Try another word.",
    clear: "Clear filters",
  },
  more: "Show more",

  row: {
    /** A no-break space keeps the number with "Collection" at 375px. */
    payment: "{name} paid Collection {number}",
    slip: "{name} confirmed the Slip",
    manual: "{name} recorded it",
    edited: "Edited",
    /** A Pool expense's second line: "Food · split 6 ways". */
    split: "split {count} {count|way|ways}",
    /** SUC-22: an approved Advance paid back before the Settlement. A space: {name} may carry "(you)". */
    advancePayback: "Advance paid back to {name}",
    advancePaybackFor: "“{title}”",
    in: "Money in",
    out: "Money out",
    ownMoneyEnd: "Own money",
    ownMoneyBy: "{name} paid with own money",
    noReceipt: "No Receipt",
    takeBack: "{name} took money back from the pool",
  },
  owed: {
    title: "The Pool wallet owes {name}",
    costs: "{count} own-money {count|cost|costs}",
    noReceipt: "{count} with no Receipt",
    notHolder: "Paid back in the Settlement",
    /** TODO(designer): English not given in Jira. */
    holderCosts: "{count} own-money {count|cost|costs} · not out of the pool yet",
    takeBack: "Take it back from the pool",
    /** TODO(designer): English not given in Jira. */
    takeBackNone: "The pool has no money to take back right now",
    settlementStarted: "Settle-up has started. What's left is already in the settle-up transfers.",
  },
  /**
   * SUC-84, the take-back sheet. TODO(designer): Jira gives English only for `settling`; every other line
   * here is a placeholder translation of the designer's Thai, for them to replace.
   */
  takeBack: {
    /** TODO(designer): English not given in Jira. */
    title: "Take money back from the pool",
    description: "The pool money sits in the Trip account you hold. This record tells everyone you took this part back.",
    amountLabel: "How much to take back",
    help: "You can take back up to {max}",
    helpWallet: "You can take back up to {max}, as much as the pool has",
    owes: "The pool owes you",
    wallet: "The pool has",
    left: "The pool will have",
    leftShort: "Left to pay back at settle-up",
    submit: "Record taking back {amount}",
    submitPlain: "Record taking it back",
    saving: "Saving…",
    cancel: "Cancel",
    over: "You can take back at most {max}",
    errorSummary: "Fix the amount before saving",
    issues: {
      amount: {
        required: "Enter the amount you took back",
        invalid: "Enter a number, like 800",
        too_small: "Enter more than ฿0",
      },
      other: "Check this field again",
    },
    settling: "Settle-up has started, so you can't take money back from the pool. What's left is already in the settle-up transfers.",
    footnote: "Everyone sees this in the Pool log, as money out",
    failed: "Couldn't save. Try again.",
    closed: "This Trip is closed, so you can't take money back from the pool",
    forbidden: "You can't do this any more. Only whoever holds the Trip's money now can take money back from the pool.",
    saved: "Recorded: money taken back from the pool",
  },
  method: {
    transfer: "Transfer",
    cash: "Cash",
  },

  history: {
    title: "Change history",
    note: "Every add, edit and delete in this Trip: money records, Members, Invite links and Trip details, plus Itinerary items edited or deleted through an AI app. Nobody can edit or delete this list.",
    only: "Only: {subject}",
    showAll: "Show all",
    empty: {
      title: "No changes yet",
      body: "When someone adds, edits or deletes a money record, it shows up here.",
    },
    more: "Show more",
    deleted: "Deleted",
    collection: "Collection {number}",
    payment: {
      createSlip: "{actor} confirmed {member}'s Slip",
      createManual: "{actor} recorded {member}'s Payment",
      edit: "{actor} edited {member}'s Payment",
      delete: "{actor} deleted {member}'s Payment",
      subject: "{member}'s Payment · {collection}",
    },
    ownMoneyCost: {
      create: "{actor} added the own-money cost “{title}”",
      edit: "{actor} edited the own-money cost “{title}”",
      delete: "{actor} deleted the own-money cost “{title}”",
      createFor: "{actor} added {payer}'s own-money cost “{title}”",
      editFor: "{actor} edited {payer}'s own-money cost “{title}”",
      deleteFor: "{actor} deleted {payer}'s own-money cost “{title}”",
      subject: "Own-money cost “{title}”",
    },
    takeBack: {
      create: "{actor} took {amount} back from the pool",
      /** TODO(designer): English not given in Jira. */
      subject: "Took {amount} back from the pool",
    },
    expense: {
      create: "{actor} added the expense “{title}”",
      edit: "{actor} edited the expense “{title}”",
      delete: "{actor} deleted the expense “{title}”",
      subject: "Expense “{title}”",
    },
    collectionChange: {
      create: "{actor} started {collection}",
      edit: "{actor} edited {collection}",
      delete: "{actor} deleted {collection}",
    },
    // SUC-61.
    member: {
      create: "{actor} added {member}",
      delete: "{actor} removed {member} from the Trip",
      /** No actor: the person who joined is the subject. */
      joined: "{member} joined with the Invite link",
    },
    /** No actor: the app cancelled it, like `member.joined`. No fields. */
    holderRequest: {
      cancelled: "The request for {member} to be Money holder was cancelled: money has gone through the Pool wallet",
      subject: "Money holder",
    },
    inviteLink: {
      create: "{actor} made a new Invite link",
      turnOff: "{actor} turned off the Invite link",
      subject: "Invite link",
    },
    slip: {
      reject: "{actor} rejected {member}'s Slip",
      subject: "{member}'s Slip",
    },
    transfer: {
      sent: "{actor} marked a transfer to {member} as sent",
      // SUC-82. {receiver}: the Name-only Member; {payer}: who paid them.
      sentUndone: "{actor} undid “Sent” to {receiver}",
      receivedOnBehalf: "{actor} confirmed for {receiver} that {payer}'s {amount} arrived",
      soloClose: "{actor} paid {receiver} and cleared it, as nobody else could confirm",
      subject: "Transfer to {member}",
    },
    // SUC-79: the Trip creator changed the Trip's name, destination or dates. The title says old and new.
    tripDetails: {
      name: "{actor} renamed the trip from “{old}” to “{new}”",
      destination: "{actor} changed the destination from {old} to {new}",
      dates: "{actor} changed the trip dates from {old} to {new}",
      subject: "Trip details",
    },
    itineraryItem: {
      edit: "{actor} edited “{title}” in the Itinerary",
      delete: "{actor} deleted “{title}” from the Itinerary",
      subject: "Itinerary item “{title}”",
    },
    fields: {
      amount: "Amount",
      amountPerMember: "Amount per person",
      memberAmount: "{name} to pay",
      receivedDate: "Date received",
      dueDate: "Due date",
      method: "Paid by",
      name: "Collection name",
      note: "Note",
      title: "Item",
      spentOn: "Date paid",
      category: "Category",
      chargedTo: "Split with",
      itemDate: "Day",
      itemTime: "Time",
      mapUrl: "Map link",
    },
    /** A chargedTo side that is every Member, and the separator between names: "Split with: Everyone → Noon, Bom, Guy". */
    chargedAll: "Everyone",
    nameSeparator: ", ",
    blank: "Blank",
    /** Screen reader sentences: the strike-through and the arrow are hidden from them. */
    sr: {
      edit: "{field} changed from {before} to {after}",
      delete: "{field} before it was deleted: {value}",
    },
    reasonFrom: "Reason from {name}",
    /** Who made a change, when that Member has since been removed from the Trip. */
    removedMember: "{name} (left the Trip)",
  },
} as const satisfies Strings["poolLog"];
