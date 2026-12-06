// The daily Pool digest card (SUC-84, ADR 0009 section 7; words: designer, Jira 12353 section 4): the bot
// pushes it into the Trip's linked LINE group at 20:00 Bangkok on a day money left the Pool. The kicker
// is bot.kicker. One total, no rows by kind. The window is 20:00 to 20:00, so the card never says "วันนี้".
// Group rule (SUC-77): no Member name and no ฿ figure; the amounts and receipts are behind the button.
export const botDigest = {
  title: "เงินออกจากกองกลาง",
  /** The one total: how many times money left the Pool wallet in the window. */
  count: "{n} รายการ",
  window: "ใน 24 ชั่วโมงที่ผ่านมา",
  /** In place of any amount: the app shows them, to Members only. */
  inApp: "ดูจำนวนเงินและใบเสร็จในแอป",
  open: "ดูในแอป",
  alt: "24 ชั่วโมงที่ผ่านมา มีเงินออกจากกองกลาง {n} รายการ · ดูในแอป",
} as const;
