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
    /** The Collections head link for the Trip creator and the Money holder, once a Collection exists. */
    newRound: "New Collection",
    pill: {
      rejected: "Slip rejected",
      waiting: "Being checked",
    },
    pay: "Pay {amount}",
    resend: "Send a new Slip",
    empty: {
      title: "No Collections yet",
      body: "Start collecting into the Pool wallet, then share in your LINE group so everyone can tap to pay.",
      start: "Start collecting",
      invite: "Invite friends",
      wait: "Once the Trip creator or Money holder starts collecting, you'll see what to pay here.",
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
    // The tab and the กองกลาง screen title (SUC-104): "Pool wallet" wraps out of the tab pill at 360px. The term stays Pool wallet elsewhere.
    pool: "Pool",
    plan: "Plan",
    members: "Members",
  },
} as const satisfies Strings["tripHome"];
