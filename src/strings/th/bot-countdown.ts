// SUC-116: the Countdown card (owner's pick, 25 Dec 2026). The bot pushes it into the Trip's linked LINE group
// at 20:00 Bangkok on a day someone sent a first Slip for a Collection. The kicker is bot.kicker.
// Group rule (SUC-77): no Member name and no ฿ figure. It says "ส่งแล้ว", never "จ่ายแล้ว": a Slip may still be
// waiting, or have been rejected, and the group is never told which. "Today" is the 24 hours to 20:00.
export const botCountdown = {
  /** No-break spaces keep "2 คน" whole: the title takes two lines beside the picture. */
  title: "วันนี้ส่งสลิปเพิ่มอีก\u00a0{n}\u00a0คน",
  left: "เหลืออีก\u00a0{left}\u00a0คน",
  count: "{collection} · ส่งแล้ว {sent} จาก {total} คน",
  body: "บอทไม่บอกว่าใคร แต่น่าจะมีคนกำลังเปิดแอปธนาคารอยู่",
  open: "เช็กในแอป",
  alt: "วันนี้ส่งสลิปเพิ่มอีก {n} คน เหลืออีก {left} คน · {collection}",
} as const;
