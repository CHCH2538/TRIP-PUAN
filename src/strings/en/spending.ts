// Spending charts on the Trip home (SUC-25, ui-v1 S06b cats/days/numbers/long). Approved Pool expenses
// only, the same total as "ใช้ไป" in the hero. Thai terms: รายจ่าย (Pool expense), หมวด (category),
// บันทึกกองกลาง (Pool log). The folded row is "อีก n หมวด", never "อื่นๆ": that is a real category.
import type { Strings } from "@/strings";

export const spending = {
  title: "What we spent on",
  /** The section head link: the Pool log, money out only. Screen readers hear the title after it. */
  poolLog: "See list",
  empty: "No Pool expenses yet. Once the first one's recorded, you'll see spending by category and by day.",

  view: {
    label: "View",
    category: "By category",
    day: "By day",
    /** A toggle: on, the chart becomes a table with the same numbers. */
    numbers: "Numbers",
  },

  summary: {
    category: "{count} {count|category|categories} · {total} in all · Tap a category to see its items",
    day: "First {sofar} of {days} {days|day|days} · {total} in all",
  },

  category: {
    /** After the visible "58%". */
    shareSr: " of spending",
    more: "{count} more {count|category|categories}",
    /** After the folded names: the row opens the table, which lists every category. */
    moreSr: " Tap to see every category as numbers",
  },

  day: {
    today: "Today",
    future: "Not yet",
    /** The whole chart is one image to screen readers; this is its name. */
    chartLabel: "Spending per day, {dates}: {series}",
    pointPast: "{date} {amount}",
    pointToday: "{date} (today) {amount}",
    pointFuture: "{date} not yet",
    chartAverage: "Average {amount} a day over the first {count} {count|day|days}",
    /** The key under the chart names the dashed line in words. */
    averageKey: "Dashed line: average {amount} a day (first {count} {count|day|days})",
    /** Long Trips print no number on each column, so the key gives the highest day. */
    highest: "Biggest day: {date}, {amount}",
    /** Pool expenses dated before the Trip's first day are counted in the total, not drawn as a column. */
    beforeTrip: "{amount} spent before the Trip started, already in the total",
  },

  table: {
    categoryCaption: "Spending by category, all categories",
    dayCaption: "Spending by day",
    category: "Category",
    day: "Day",
    spent: "Spent",
    share: "%",
    categoryTotal: "Total, {count} {count|category|categories}",
    beforeTrip: "Before the Trip",
    dayTotal: "Total, first {count} {count|day|days}",
    /** With expenses before the Trip: the total is not only the days listed. */
    totalAll: "Total",
    average: "Average per day",
  },
} as const satisfies Strings["spending"];
