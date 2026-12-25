// SUC-116: the bot's 1:1 messages about a payment. To whoever is being paid when someone says they paid, and to
// whoever paid when that is confirmed or refused. The kicker is bot.kicker. 1:1 only, so a Member name and an
// amount may show (SUC-77 is about groups); never an account number, a QR or a link that acts by itself.
// The words say what someone reported. Only the receiver knows whether the money arrived.
export const botPayment = {
  /** The rows under the amount. */
  forWhat: "สำหรับ",
  toPay: "ต้องจ่าย",
  left: "ยังเหลือ",
  /** What a payment was for, when it isn't a Collection. */
  sideExpenses: "จ่ายแยก {n} รายการ",
  settlement: "เคลียร์เงิน",
  noCollection: "กองกลาง ไม่ได้ระบุรอบ",
  openInApp: "ดูในแอป",

  /** To the receiver: a Side payment or a Settlement transfer marked sent. */
  sent: {
    title: "{name}แจ้งว่าโอนให้คุณแล้ว",
    body: "เช็กในแอปธนาคารก่อน ถ้าเงินเข้าแล้ว ค่อยกดยืนยัน",
    button: "เช็กและยืนยัน",
    alt: "{name}แจ้งว่าโอนให้คุณ {amount} แล้ว เช็กในแอปธนาคารก่อน แล้วกดยืนยัน",
  },
  /** To the Trip creator, who confirms for a receiver with no account (SUC-82). */
  sentOnBehalf: {
    title: "{name}แจ้งว่าโอนให้{receiver}แล้ว",
    body: "คุณเป็นคนยืนยันแทน{receiver} ถามก่อนว่าเงินเข้าแล้ว ค่อยกดยืนยัน",
    alt: "{name}แจ้งว่าโอนให้{receiver} {amount} แล้ว คุณเป็นคนยืนยันแทน",
  },
  /** To the Money holder: a Slip to check. */
  slip: {
    title: "{name}ส่งสลิปให้คุณตรวจ",
    body: "ดูสลิปและเช็กในแอปธนาคารก่อน ถ้าเงินเข้าแล้ว ค่อยกดยืนยัน",
    button: "ดูสลิป",
    alt: "{name}ส่งสลิปให้คุณตรวจ · {what} เช็กในแอปธนาคารก่อน แล้วกดยืนยัน",
  },
  /** To the Member who was paid back for an Advance. Nothing to confirm. */
  paidBack: {
    title: "{name}บันทึกว่าคืนเงินให้คุณ",
    body: "ถ้ายังไม่ได้เงิน บอก{name}ได้เลย",
    alt: "{name}บันทึกว่าคืนเงินให้คุณ {amount} · {what}",
  },

  /** To the payer. */
  confirmed: {
    title: "{name}ยืนยันแล้ว",
    paid: "นับว่าจ่ายแล้ว ไม่ต้องทำอะไรต่อ",
    partly: "จ่ายแล้วบางส่วน",
    /** A Slip with no Collection: it only adds to the Balance. */
    toBalance: "เข้ากองกลางแล้ว นับเป็นยอดของคุณ",
    alt: "{name}ยืนยันแล้ว {amount} · {what}",
    altPartly: "{name}ยืนยันแล้ว {amount} · {what} ยังเหลือ {left}",
  },
  rejected: {
    title: "สลิปไม่ผ่าน",
    reason: "เหตุผลจาก{name}",
    body: "ยังไม่นับว่าจ่ายรอบนี้",
    bodyNoCollection: "ยังไม่นับว่าจ่าย",
    alt: "สลิปไม่ผ่าน เหตุผลจาก{name}: {reason} เปิดดูในแอปแล้วส่งสลิปใหม่",
    /** No new Slip can be sent (the Settlement started, or they left the Trip). */
    altFinal: "สลิปไม่ผ่าน เหตุผลจาก{name}: {reason}",
  },
  notReceived: {
    title: "{name}แจ้งว่าเงินยังไม่เข้า",
    /** Said by someone else for a receiver with no account (SUC-82). */
    titleOnBehalf: "{name}แจ้งว่า{receiver}ยังไม่ได้เงิน",
    body: "เช็กในแอปธนาคารก่อน ถ้าโอนไปแล้วจริง กดโอนแล้วใหม่",
    alt: "{name}แจ้งว่าเงิน {amount} ยังไม่เข้า เช็กในแอปธนาคาร แล้วแจ้งอีกครั้ง",
  },
} as const;
