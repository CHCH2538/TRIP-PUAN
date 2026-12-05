// The Settlement (SUC-27): one set of transfers that brings every Balance to zero, in the Settling phase.
// Inside the app only, so amounts and Balances show here (never on a share card or in a group). A
// transfer is done when the person receiving it taps ได้รับแล้ว; there is no Slip check. Money left in
// the Pool wallet is paid out by the Money holder in the same set, as "กองกลาง".
export const settlement = {
  /** A party that is the Pool wallet. The Money holder pays or receives for it. */
  pool: "กองกลาง",
  poolBy: "กองกลาง ({name}โอน)",
  poolTo: "กองกลาง ({name}รับ)",
  me: "{name} (ฉัน)",

  // Before the Settlement exists (Trip home, Settling).
  start: {
    title: "เคลียร์เงิน",
    body: "ทริปจบแล้ว กดเริ่มเพื่อดูว่าใครต้องโอนให้ใคร แอปคิดให้โอนน้อยครั้งที่สุด และรวมเงินที่เหลือในกองกลาง สำรองจ่าย และจ่ายแยกไว้แล้ว",
    button: "เริ่มเคลียร์เงิน",
    pending: "กำลังคิดรายการโอน…",
    /** Everyone else, until the Trip creator or the Money holder starts it. {names}: theirs. */
    waiting: "รอ{names} กดเริ่มเคลียร์เงิน",
    namesJoin: "หรือ",
    failed: "เริ่มไม่สำเร็จ ลองอีกครั้ง",
  },

  // The Trip home section once it exists.
  section: {
    pay: "ที่ฉันต้องโอน",
    receive: "ที่ฉันจะได้รับ",
    payTo: "โอนให้ {name}",
    payFromPool: "โอนจากกองกลางให้ {name}",
    receiveFrom: "รับจาก {name}",
    receiveIntoPool: "รับเข้ากองกลางจาก {name}",
    /** Under a row: who confirms it. */
    confirmsIt: "{name}เป็นคนกดยืนยัน",
    youConfirm: "คุณกดยืนยันเมื่อเงินเข้า",
    noQr: "ยังไม่มีพร้อมเพย์ · โอนตามที่ตกลงกัน",
    /** The one primary: the first transfer still to make. */
    payButton: "โอน {amount} ให้ {name}",
    nothing: "คุณไม่ต้องโอนหรือรับเงิน ยอดของคุณลงตัวแล้ว",
    allDone: "รายการของคุณเคลียร์ครบแล้ว",
    whole: "ทั้งทริป",
    seeAll: "ดูทั้งหมด",
    progress: "เคลียร์แล้ว {done} จาก {total} รายการ",
    /** For a receiver with no PromptPay on file, over the way in to add one (SUC-38). */
    addPromptPay: "ใส่พร้อมเพย์ไว้ คนที่โอนให้คุณจะสแกน QR ได้เลย",
  },

  status: {
    todo: "ยังไม่โอน",
    sent: "แจ้งว่าโอนแล้ว",
    received: "ได้รับแล้ว",
  },

  /** A record changed after the Settlement was made: what is done stays, the rest was worked out again. */
  recalculated: {
    title: "รายการโอนเปลี่ยนเมื่อ {date}",
    body: "มีคนแก้รายการเงินหลังเริ่มเคลียร์เงิน โอนที่ยืนยันแล้วยังนับอยู่ ไม่ต้องโอนซ้ำ ที่เหลือแอปคิดใหม่แล้ว ดูรายการโอนของคุณด้านล่าง",
  },

  // Every transfer, for everyone (S06c progress).
  list: {
    /** The screen's TopBar. */
    screenTitle: "รายการโอนทั้งหมด",
    title: "ใครโอนให้ใคร",
    count: "{count} รายการ",
    /** When every transfer is received. */
    allReceived: "ได้รับครบทุกรายการแล้ว ยอดของทุกคนเป็น ฿0",
    /** Until then. */
    closeHint: "เมื่อได้รับครบทุกรายการ คนสร้างทริปปิดทริปได้",
    empty: "ไม่มีรายการโอน ยอดของทุกคนลงตัวแล้ว",
    from: "{from} → {to}",
  },

  // The payer's sheet (S15 pay).
  pay: {
    title: "โอนเคลียร์เงิน",
    to: "โอนให้ {name}",
    fromPool: "โอนจากกองกลางให้ {name}",
    qrLabel: "QR พร้อมเพย์ {amount} ให้{name}",
    qrTo: "{name} · {masked}",
    amountInQr: "ยอดอยู่ใน QR แล้ว",
    longPressSave: "กดค้างที่ QR เพื่อบันทึกรูป",
    /** The receiver has no PromptPay on file: no QR, pay them directly. */
    noQrTitle: "{name}ยังไม่ได้ใส่พร้อมเพย์",
    noQrBody: "โอนให้{name}ทางที่สะดวก เช่นถามเลขบัญชีในแชต หรือจ่ายเงินสด แล้วกด “โอนแล้ว”",
    note: "โอนแล้วกด “โอนแล้ว” {name}จะเป็นคนยืนยันว่าได้รับ",
    sent: "โอนแล้ว",
    sending: "กำลังแจ้ง…",
    /** After โอนแล้ว, until the receiver confirms. */
    waiting: "แจ้ง{name}แล้วเมื่อ {when} · รอ{name}ยืนยัน",
    close: "ปิด",
  },

  // The receiver's sheet (S15 receive).
  receive: {
    title: "รับเงินเคลียร์",
    from: "รับเงินจาก {name}",
    intoPool: "รับเข้ากองกลางจาก {name}",
    sentAt: "{name}แจ้งว่าโอนแล้ว {when}",
    notSent: "{name}ยังไม่ได้แจ้งว่าโอน กดยืนยันได้เลยถ้าเงินเข้าแล้ว",
    check: "เช็กยอดในแอปธนาคารก่อนกดยืนยัน",
    confirm: "ได้รับแล้ว",
    confirming: "กำลังยืนยัน…",
  },

  /** Someone who neither pays nor receives it opens a transfer. */
  view: {
    title: "รายการโอน",
    waitingFor: "รอ{name}กดยืนยันว่าได้รับ",
  },

  // Both sides, once the receiver confirmed (S15 done).
  done: {
    stamp: "เคลียร์แล้ว",
    title: "เคลียร์รายการนี้แล้ว",
    line: "{from} → {to} {amount}",
    confirmedBy: "{name}ยืนยัน {when}",
    finish: "เสร็จ",
  },

  // Errors from the sheets.
  changed: {
    title: "รายการโอนเปลี่ยนก่อนคุณบันทึก",
    body: "มีคนแก้รายการเงิน แอปเลยคิดรายการโอนใหม่ ที่คุณเพิ่งกดยังไม่ได้บันทึก โหลดรายการโอนล่าสุด แล้วทำอีกครั้ง",
    action: "โหลดรายการโอนล่าสุด",
  },
  /** C7 progress, shared to the group as text: counts only, never an amount or a name. */
  share: {
    button: "แชร์ความคืบหน้าในกลุ่ม",
    text: "ทริป “{trip}” เคลียร์เงินแล้ว {done} จาก {total} รายการ เปิดดูรายการของคุณ: {url}",
    textDone: "ทริป “{trip}” เคลียร์เงินครบ {total} รายการแล้ว ดูรายการ: {url}",
  },
  /** The reads disagreed twice (a record was changing): nothing was saved. */
  tryAgain: {
    title: "ยังแสดงรายการโอนไม่ได้",
    body: "มีคนกำลังแก้รายการเงินอยู่ ไม่มีอะไรของคุณเปลี่ยน รอสักครู่แล้วกดโหลดใหม่",
    action: "โหลดใหม่",
  },
  forbidden: "รายการนี้ไม่ใช่ของคุณ",
  closed: "ทริปนี้ปิดแล้ว แก้ไขไม่ได้",
  failed: "บันทึกไม่สำเร็จ ลองอีกครั้ง",
} as const;
