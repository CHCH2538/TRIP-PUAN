// C3 payment reminder (SUC-37, ui-v1 C3): the one message the bot pushes, into the Trip's linked LINE
// group 3 days and 1 day before a Collection's due date, while someone is unpaid. The kicker is bot.kicker.
// Group rule (SUC-77): no Member name and no ฿ figure. The card counts who has paid; the amount is behind the
// Pay button. SUC-116: it never says how many haven't paid. A rejected Slip counts there, so next to the
// Countdown card's "left" that number would tell the group a Slip was rejected.
export const botReminder = {
  /** Title by days left. The server only sends 3 and 1; the others keep the card honest if that changes. */
  titleDays: "อีก {days} วันครบกำหนด",
  titleTomorrow: "พรุ่งนี้ครบกำหนด",
  titleToday: "วันนี้ครบกำหนด",
  /** Under the title: the Collection's default name and the due date. */
  lead: "{collection} · ภายใน {date}",
  paidCount: "จ่ายแล้ว {paid} จาก {count} คน",
  /** In place of any amount: each Member sees their own behind the button. */
  amountInApp: "กดจ่ายเลยเพื่อดูว่าคุณต้องจ่ายเท่าไร",
  pay: "จ่ายเลย",
  alt: "{trip}: {title} · {collection} ภายใน {date} · {paid}",
} as const;
