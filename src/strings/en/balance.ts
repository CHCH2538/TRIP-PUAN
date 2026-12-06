// Balance (SUC-24): one Member's Balance and where it comes from, and every Member's Balance on S16.
// Thai terms: ยอด = Balance, กองกลาง = Pool wallet, รอบเก็บเงิน = Collection, สลิป = Slip,
// เคลียร์เงิน = Settlement, ลงตัวแล้ว = a Balance of ฿0 (เคลียร์แล้ว only after Settlement).
// Balances stay in the app: never in the LINE group or a share card.
import type { Strings } from "@/strings";

export const balance = {
  title: {
    viewer: "My Balance",
    other: "{name}'s Balance",
  },

  /** The sign always comes with one of these words, never colour alone. */
  word: {
    owed: "To get back",
    owes: "To pay",
    even: "All square",
  },

  /** Before any expense is shared, a positive Balance is only what was paid in: no sign, no "To get back" (as the home row). */
  paidOnly: {
    word: "Paid in",
    note: "No expenses to split yet",
  },

  hero: {
    /** "Paid in ฿10,000 + Advances ฿1,200 − Share of costs ฿8,920 − Paid back early ฿500 = +฿1,780"; terms at ฿0 are left out. */
    paidIn: "Paid in",
    /** Approved Advances they paid (SUC-22). */
    advances: "Advances",
    /** Side expenses they paid, less their own share (SUC-23). */
    sideExpensesPaid: "Side expenses paid",
    shares: "Share of costs",
    /** SUC-85, signed. */
    sidePayments: "Side payments",
    /** What the Money holder paid them back on their Advances before the Settlement. */
    repaid: "Paid back early",
  },

  phase: {
    open: "This Balance can change until the Trip ends, each time someone pays in or an expense is split.",
    settling: "The Trip has ended. This Balance decides who transfers to whom in the Settlement.",
    closed: "The Trip is Closed. This Balance can't change.",
  },

  pending: {
    title: "{amount} waiting to be confirmed, not counted yet",
    body: "Slips sent and waiting for {holder} to check their bank and confirm. Once confirmed, they count in this Balance.",
  },

  list: {
    title: "Where this Balance comes from",
    poolLog: "Pool log",
  },

  row: {
    payment: "Paid Collection {number}",
    paymentSub: "Into the Pool wallet",
    /** A confirmed payment with no Collection (a Slip sent in chat while none was open). */
    poolPayment: "Paid into the Pool wallet",
    poolPaymentSub: "Slip sent in chat · {date}",
    /** "Food · ฿5,940 split 6 ways" */
    shareSub: "{category} · {total} split {count} {count|way|ways}",
    in: "Paid in",
    out: "Share of costs",
    /** Their own approved Advance: "Travel · split 6 ways". */
    advanceSub: "{category} · split {count} {count|way|ways}",
    advance: "Advance",
    /** Their share of an approved Advance: "Ton's Advance · ฿600 split 6 ways". */
    advanceShareSub: "{name}'s Advance · {total} split {count} {count|way|ways}",
    ownMoney: "Own money",
    ownMoneyShareSub: "{name}'s own money · {total} split {count} {count|way|ways}",
    /** The Money holder paid them back early; the sub is the Advance's title. */
    payback: "Advance paid back",
    /** SUC-84: the Money holder took money back from the Pool wallet. */
    takeBack: "Took money back from the Pool wallet",
    takeBackSub: "For costs paid with own money",
    /** SUC-97: the sub line of a pay-back or take-back whose Advance or own-money cost was deleted. */
    deletedAdvance: "Deleted Advance",
    deletedOwnMoneyCost: "Deleted own-money cost",
    paidBack:"Paid back early",
    /** A Side expense they paid: "Side expense · ฿300 split 3 ways". */
    sideExpenseSub: "Side expense · {total} split {count} {count|way|ways}",
    sideExpensePaid: "Paid for others",
    /** Their share of someone else's Side expense: "Guy's Side expense · ฿90 split 3 ways". */
    sideExpenseShareSub: "{name}'s Side expense · {total} split {count} {count|way|ways}",
    /** SUC-85, a confirmed Side payment. */
    sidePaymentSent: "Side payment to {name}",
    sidePaymentReceived: "Side payment from {name}",
    sidePaymentSub: "{count} Side {count|expense|expenses}",
    sidePaymentWord: "Side payment",
  },

  empty: {
    title: "Nothing here yet",
    viewer: "When you pay into the Pool wallet, or an expense is split with you, it shows up here.",
    other: "When {name} pays into the Pool wallet, or an expense is split with {name}, it shows up here.",
  },

  // S16 with Balances.
  summary: {
    help: "Balance = what they paid − their share of costs · Plus gets money back, minus pays",
    /** Nobody has a share yet: every figure is money paid in. */
    helpNoShares: "No expenses to split yet. Each Balance is what that person has paid in so far.",
    /** Added to `help` when some rows have no share yet. */
    helpPaidOnly: "A Balance with no + or − is money paid in: no expense has been split with that person yet.",
    nothingRecorded: "No money records yet",
    pool: "In the Pool wallet",
    poolSub: "Everyone's Balances add up to what's left in the Pool wallet.",
    shortfall: "Shortfall",
    shortfallSub: "Everyone's Balances add up to minus the Shortfall.",
  },
} as const satisfies Strings["balance"];
