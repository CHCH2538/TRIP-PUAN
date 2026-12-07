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

  /** SUC-102: the Pool wallet tab's Collections above the log. The name is the Collection's own, so a named one keeps it. */
  rounds: {
    title: "Collections",
    /** "Collection 1 · 15 Jan" */
    row: "{name} · {date}",
    paid: "{paid} of {count} paid",
    /** The head link for the Trip creator and the Money holder. */
    newRound: "New Collection",
    empty: "No Collections yet",
  },
  /** SUC-102: what sits beside the Pool wallet and never moves it. */
  outside: {
    title: "Outside the Pool wallet",
    side: { title: "Side expenses", sub: "{count} {count|bill|bills}" },
    advances: { title: "My Advances", sub: "The Pool wallet pays you back" },
  },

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
    takeBack: "{name} took money back from the Pool wallet",
  },
  owed: {
    title: "The Pool wallet owes {name}",
    costs: "{count} own-money {count|cost|costs}",
    noReceipt: "{count} with no Receipt",
    notHolder: "Paid back in the Settlement",
    holderCosts: "{count} own-money {count|cost|costs} · not out of the Pool wallet yet",
    takeBack: "Take it back from the Pool wallet",
    takeBackNone: "The Pool wallet has nothing to take back right now",
    settlementStarted: "The Settlement has started. What's left is already in the Settlement transfers.",
  },
  /** SUC-84, the take-back sheet (designer, PR #294 comment 7454903838). */
  takeBack: {
    title: "Take money back from the Pool wallet",
    description: "The Pool wallet's money is in the Trip account you hold. This record tells everyone you took this part back.",
    amountLabel: "How much to take back",
    help: "You can take back up to {max}",
    helpWallet: "You can take back up to {max}, all the Pool wallet has",
    owes: "The Pool wallet owes you",
    wallet: "The Pool wallet has",
    left: "The Pool wallet will have",
    leftShort: "Paid back in the Settlement",
    submit: "Record {amount} taken back",
    submitPlain: "Record it as taken back",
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
    settling: "The Settlement has started, so you can't take money back from the Pool wallet. What's left is already in the Settlement transfers.",
    footnote: "Everyone sees this in the Pool log, as money out.",
    failed: "Couldn't save. Try again.",
    closed: "This Trip is Closed, so you can't take money back from the Pool wallet.",
    forbidden: "You can't do this anymore. Only the person holding the Trip's money now can take money back from the Pool wallet.",
    saved: "Saved. You took money back from the Pool wallet.",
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
      create: "{actor} took {amount} back from the Pool wallet",
      subject: "Take-back of {amount}",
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
      /** SUC-106: the edit changed only amounts (the Trip creator lowered them). */
      lower: "{actor} lowered the amount in {collection}",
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
    // SUC-85: a Side payment's life. English from SUC-85 comment 12383 and the designer's review on PR #304. Where the actor is the sender or the receiver, only the other one is named.
    sidePayment: {
      created: "{actor} made a Side payment to {receiver}: {amount} · {n} {n|bill|bills}",
      sent: "{actor} marked a Side payment to {receiver} as sent: {amount} · {n} {n|bill|bills}",
      sentUndone: "{actor} undid “Sent” on the Side payment to {receiver}: {amount}",
      confirmed: "{actor} confirmed the Side payment from {sender} came in: {amount}",
      notReceived: "{actor} said the money from {sender} hasn't come in: {amount}",
      notReceivedOnBehalf: "{actor} said for {receiver} that the money from {sender} hasn't come in: {amount}",
      cancelledBySender: "{actor} cancelled the Side payment to {receiver}: {amount} · {n} {n|bill|bills}",
      cancelledByReceiver: "{actor} cancelled the Side payment from {sender}: {amount} · {n} {n|bill|bills}",
      cancelledOnBehalf: "{actor} cancelled, for {receiver}, the Side payment from {sender}: {amount} · {n} {n|bill|bills}",
      allCancelled: "{count} unconfirmed Side {count|payment was|payments were} cancelled because the Settlement started. They're already in the Settlement.",
      subject: "Side payment {sender} → {receiver}",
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
    /** SUC-106: a Member lowered to ฿0, after the amount: "฿0 (nothing to pay)". */
    nothingToPay: "(nothing to pay)",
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
