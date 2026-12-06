// Trip home (SUC-15, ui-v1 S06a–S06d): the Pool wallet, my Collections, who has paid, my Balance.
// Thai terms: กองกลาง = Pool wallet, บันทึกกองกลาง = Pool log, รอบเก็บเงิน = Collection, ยอดของฉัน = my Balance,
// ลงตัวแล้ว = a Balance of ฿0 (เคลียร์แล้ว only after Settlement), กำหนดการ = Itinerary.
import type { Strings } from "@/strings";

export const tripHome = {
  switcher: "Switch Trip, now: {name}",
  meta: "{destination} · {dates} · {count} {count|person|people}",
  chip: {
    preTrip: "Pre-trip · {days} {days|day|days} to go",
    preTripTomorrow: "Pre-trip · tomorrow",
    trip: "During the Trip · day {day} of {days}",
    settling: "Settling",
    closed: "Closed",
  },
  moneyHolder: "Money holder",

  hero: {
    pool: "Pool wallet",
    poolLeft: "Left in Pool wallet",
    myBalance: "My Balance",
    closed: "Closed {date}",
    closedValue: "Everyone at {amount}",
    collected: "{collected} of {target} collected",
    noMoney: "No money in yet",
    spent: "{spent} of {collected} spent",
    shortfall: "Shortfall {amount}",
    owes: "You owe",
    owed: "You get back",
    even: "All square",
    /**
     * The progress bar's own short name. The line under it already says the amounts, so the bar
     * doesn't repeat them to screen readers (C-24): "Collected into Pool wallet, 67%".
     */
    progress: {
      collected: "Collected into Pool wallet",
      spent: "Spent from Pool wallet",
    },
  },

  banner: {
    waitingTitle: "Slip waiting for the Money holder",
    waitingBody: "{holder} will check their bank and confirm. You'll see it here. No need to pay again.",
    shortfallTitle: "Shortfall of {amount}",
    shortfallBody:
      "More was spent than collected. {holder} (Money holder) covered it with their own money for now. It counts in the Settlement.",
    /** Under the Shortfall Banner, Trip creator and Money holder only: opens a new Collection to cover it. */
    topUp: "Collect more",
  },

  collections: {
    title: "Collections",
    /** The Collections head link for the Trip creator and the Money holder, once a Collection exists. */
    newRound: "New Collection",
    /** Under the Collections head when no Collection is left to pay (Trip creator and Money holder only). */
    allPaid: "Everyone's paid every Collection",
    due: "Due {date}",
    mine: "Mine",
    pill: {
      unpaid: "Unpaid",
      overdue: "Overdue",
      rejected: "Slip rejected",
      left: "{amount} left",
      waiting: "Being checked",
      paid: "Paid",
    },
    note: {
      partial: "Paid {amount}",
      waiting: "Slip sent {date} · {holder} checks it",
      slip: "{name} confirmed {date}",
      manual: "{name} recorded it {date}",
      over: "{amount} extra, kept in your Balance",
    },
    pay: "Pay {amount}",
    payEarly: "Pay Collection {number} early {amount}",
    payRest: "Pay the rest {amount}",
    resend: "Send a new Slip",
    exempt: "Nothing to pay this time",
    paidCount: "{paid} of {count} paid",
    empty: {
      title: "No Collections yet",
      body: "Start collecting into the Pool wallet, then share in your LINE group so everyone can tap to pay.",
      start: "Start collecting",
      invite: "Invite friends",
      wait: "Once the Trip creator or Money holder starts collecting, you'll see what to pay here.",
    },
  },

  whoPaid: {
    title: "Who's paid · {name}",
    count: "{paid} of {count} paid",
    all: "See all",
    viewer: "{name} (you)",
    /** The visible line under a name, so these two never look like unpaid (C-23). */
    waiting: "Checking",
    /** Short so it stays on one line in the 375px grid; screen readers hear status.partial instead. */
    partial: "Partial",
    status: {
      paid: "Paid",
      unpaid: "Unpaid",
      partial: "Paid in part",
      waiting: "Waiting for the Money holder to check",
    },
  },

  balance: {
    title: "My Balance",
    sub: "Paid in − your share",
    subNoShares: "Paid in · no expenses to share yet",
    owed: "You get back",
    owes: "You owe",
    even: "All square",
  },

  poolLog: {
    title: "Pool log",
    all: "See all",
    emptyPreTrip: "No money in yet. Once someone pays, it shows up here.",
    empty: "Nothing in the Pool log yet",
  },

  /** The "Today" row on Mine (Trip phase, when today has Itinerary items). A time stays with its title. */
  today: {
    title: "Today",
    item: "{title}\u00a0{time}",
    join: " · ",
  },

  /** The "Add expense" button on Mine and its sheet (`?add=1`). Each option shows only when its own flag allows it. */
  addExpense: {
    button: "Add expense",
    title: "Add expense",
    pool: { title: "Paid from the Pool wallet", sub: "Pool wallet money, split with everyone or some" },
    advance: { title: "I paid for the Pool wallet", sub: "Advance · the Pool wallet pays you back" },
    side: { title: "Side expense, outside the Pool wallet", sub: "For example, I paid the taxi for 3 people" },
    /** Shown when the Pool option is hidden. {holder}: the Money holder, or the Trip creator while there is no Trip account. */
    poolByHolder: "Paid from the Pool wallet: {holder} (Money holder) adds these",
    poolByCreator: "Paid from the Pool wallet: {creator} adds these",
  },

  closed: {
    collected: "Collected",
    spent: "Total spent",
    poolLog: "Pool log",
    poolLogSub: "View only",
    members: "Members and Balances",
    membersSub: "{count} {count|person|people}",
    locked: "This Trip is Closed. Nothing can be changed.",
  },

  tabs: {
    mine: "Mine",
    pool: "Pool wallet",
    plan: "Plan",
    members: "Members",
  },
} as const satisfies Strings["tripHome"];
