// The bot's money replies (SUC-18), from docs/design/bot-replies-v1.html: A pool card ("กองกลาง"),
// B status ("ใครจ่ายแล้ว" / "สถานะ"), C Balance ("ยอดของฉัน"). Builders: src/server/line/cards/money.ts.
// Group rule (SUC-77, src/domain/group-disclosure.ts): a group reply carries no Member name and no ฿ figure.
// The keywords that trigger these live in bot.ts (dev's file).
import type { Strings } from "@/strings";

export const botMoney = {
  kicker: "Trip Puan · {name}",
  openInApp: "Open in app",
  /** "จ่ายแล้ว 5 จาก 6 คน", "จ่ายครบ 6 จาก 6 คน": the count is always in words, never only a bar. */
  paidCount: "{paid} of {count} {count|person|people} paid",
  paidAll: "All paid · {paid} of {count}",
  dueOpen: "Due {date}",
  /** Once the due date has passed. Neutral on purpose: no overdue word (เลยกำหนด, ค้าง) in a LINE group. */
  duePassed: "Was due {date}",

  // A: pool card. Goes to groups too, so a group card's Pool log rows carry no amounts.
  pool: {
    title: "Pool wallet",
    /** The label over the big amount: before any spending, with spending, during a Shortfall. */
    nowCollecting: "Collected so far",
    left: "Left in Pool wallet",
    now: "Pool wallet now",
    shortfallTitle: "Shortfall {amount}",
    shortfallBody: "The Money holder is covering it for now. It's counted at Settlement.",
    collect: "Collections",
    collectOpen: "Open now",
    collectAll: "All Collections",
    collectDone: "All paid",
    collectNone: "No Collections yet",
    /** After the collected amount: "฿50,000 จาก ฿60,000". */
    ofTarget: " of {amount}",
    spent: "Spent",
    noSpending: "No expenses yet",
    /** The folded row after the top 3 categories. Never "อื่นๆ": that is a real category. */
    moreCategories: "{count} more {count|category|categories}",
    log: "Latest in Pool log",
    logCount: "{count} {count|entry|entries}",
    logEmpty: "No entries yet",
    in: "In",
    out: "Out",
    altHead: "Pool wallet for “{name}”: {label} {amount}",
    altShortfall: "Shortfall {amount} (the Money holder is covering it)",
    altCollect: "{label} {count} ({collected} of {target})",
    altSpent: "Spent {amount}",
    // The group card (SUC-77, designer 12277): no Member name and no ฿ figure, so these carry counts only.
    /** Under the title: the open Collection due first, "ค่าที่พัก · ภายใน 15 ม.ค.". */
    heroLabel: "{collection} · {due}",
    /** Under the title once no Collection is open: "เก็บเงินทุกรอบ · ครบแล้ว". */
    heroDone: "{label} · {done}",
    /** Another open Collection, as a row: "รอบที่ 2 · จ่ายแล้ว 1 จาก 6 คน". */
    otherOpen: "{collection} · {count}",
    /** Pool log rows. Payments of one Collection on one day, by the round number, never who. */
    paidRow: "Collection {number} paid · {count} {count|person|people}",
    /** A Pool expense in a group: the word alone, never its typed title, category or amount. */
    expenseRow: "Expense",
    /** An Advance paid back from the Pool wallet: never who got it. */
    payBack: "Advance paid back",
    /** A Shortfall in words, never by how much. */
    shortTitle: "The Pool wallet is short",
    shortBody: "The Money holder is covering it for now. It's counted at Settlement. See the amount in the app.",
    altGroupHead: "Pool wallet for “{name}”",
    altExpenses: "{count} {count|expense|expenses}",
    altShort: "The Pool wallet is short. The Money holder is covering it. See the amount in the app.",
  },

  // B: status, who has paid each open Collection.
  status: {
    title: "Who paid",
    perPerson: "{amount} each",
    /** v1 Collections have one amount; when amounts differ the card never shows one Member's. */
    perPersonVaries: "Amounts differ per person",
    collected: "Collected {amount}",
    latest: "Latest: {by} confirmed {name}'s Payment · {time}",
    unpaid: "Not paid yet",
    /** 1:1 only: the Money holder sees everyone's, a Member their own. Elsewhere under ยังไม่จ่าย. Reason stays in the app. */
    rejected: "Slip didn't pass, resend",
    waiting: "Waiting for {name}",
    /** The Money holder reading about their own queue. */
    waitingMine: "To check",
    paid: "Paid",
    groupCount: "{label} · {count} {count|person|people}",
    openCollection: "Open Collection",
    /** 1:1 with the Money holder only, never in a group. */
    approvals: "{count} to approve",
    approvalsSlips: "Slips from {names}",
    approvalsMixed: "{slips} {slips|Slip|Slips} · {expenses} {expenses|expense|expenses}",
    none: "No open Collection right now",
    last: "Latest Collection",
    lastPaid: "Paid",
    lastPaidValue: "{paid} of {count} {count|person|people}",
    alt: "Who paid · {label} ({per} · {due}): {count}",
    altMany: "Who paid: {count} open {count|Collection|Collections}",
    altLatest: "Latest: {by} confirmed {name}'s Payment · {time}",
    altApprovals: "{count} to approve",
    altNone: "No open Collection right now",
    altLast: "Latest Collection, {label}: {count}",
    /** Group (SUC-77): each open Collection by its paid count. The button to who paid, and the Slips waiting. */
    namesInApp: "See who paid in the app",
    waitingSlips: "{count} {count|Slip|Slips} waiting for the Money holder",
    altCount: "Who paid · {label} ({due}): {count}",
  },

  // C: Balance. Figures only in a 1:1 chat; a group gets a short reply with no amount.
  // ฿0 is ลงตัวแล้ว; after Settlement the sub line (settledOn) says เคลียร์เงินครบ.
  balance: {
    title: "{name}'s Balance",
    owe: "To pay",
    owed: "To get back",
    clear: "All square",
    asOf: "As of {date}. It can change until the Trip ends.",
    settledOn: "Settled on {date}",
    paidIn: "Paid into Pool wallet",
    advances: "Advances",
    /** Side expenses they paid for others (จ่ายแยก, outside the Pool wallet). */
    sideExpenses: "Side expenses for others",
    share: "Share of costs",
    settlement: "Settlement transfers",
    total: "Balance",
    alt: "{name}'s Balance for “{trip}”: {amount} {word} · {rows}",
    altClear: "{name}'s Balance for “{trip}”: ฿0, all square",
    // Stage 1: no Pool expense yet, so no Balance: what they paid in and their Collections.
    paidInSoFar: "Paid into Pool wallet so far",
    noExpenses: "No expenses yet. Your Balance starts with the first one.",
    collectionPaid: "Paid",
    collectionOwes: "To pay {amount}",
    /** Their own rejected Slip, 1:1 only. The reason stays in the app (S10). */
    collectionRejected: "Slip didn't pass",
    /** A Slip was sent and the Money holder has not confirmed it yet: not owed, not paid. */
    collectionWaiting: "Checking Slip",
    viewSlip: "View Slip",
    pay: "Pay into Pool wallet",
    altPre: "{name}'s Balance for “{trip}”: paid in {amount} · no expenses yet",
    altPreOwes: "{label}: to pay {amount}, due {date}",
    altPreRejected: "{label}: Slip didn't pass, send a new one",
    altPreWaiting: "{label}: Slip sent, waiting for a check",
    // In a group: no amount anywhere, the altText included (it shows in the chat list).
    groupTitle: "Check Balances in the app",
    groupBody: "Groups don't show anyone's Balance.",
    groupHint: "Open in app, or type “My Balance” in your private chat with Trip Puan.",
    groupAlt: "Balances aren't shown in groups · Open in app, or type “My Balance” in your private chat with Trip Puan",
  },
} as const satisfies Strings["botMoney"];
