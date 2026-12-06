// SUC-85, ADR 0010: การโอนจ่ายแยก (Side payment): pay ticked Side expenses during the Trip, one transfer per
// receiver. The words are the designer's, Jira SUC-85 comments 12290 and 12383 (12383 wins where they differ).
// Reused as they are: receiverDetails (SUC-87's card, including `none`), sideExpenses.failed / closed.
// Inside the app only: nothing here goes to a LINE group.
export const sidePayments = {
  /** The Trip home row, and the title of the choose screen. */
  title: "จ่ายแยกที่ฉันต้องคืน",
  /** The Trip home row's sub line. */
  rowSub: "{n} รายการ · {amount}",

  choose: {
    lead: "ติ๊กรายการที่อยากจ่ายตอนนี้ โอนครั้งเดียวต่อคน จ่ายได้จนกว่าจะเริ่มเคลียร์เงิน ที่ไม่ได้ติ๊กจะรวมตอนเคลียร์เงิน",
    // The box for one payer. Each box is a group named `groupName`.
    groupName: "คืน{name}",
    groupSub: "{n} รายการ · รวม {amount}",
    selectAll: "เลือกทั้งหมด",
    clearSelected: "ล้างที่เลือก",
    /** A bill's second line: its date and how many share it. */
    billSub: "{date} · หาร {n} คน",
    pay: "จ่าย{name}ตอนนี้ {amount}",
    payEmpty: "ติ๊กรายการก่อน",
    selected: "เลือกแล้ว {k} จาก {n} รายการ",
    /** The payer also owes the viewer: no netting during the Trip. */
    alsoOwesMe: "{name}ก็ต้องคืนคุณ {amount} จากจ่ายแยกรายการอื่น ถ้ารอเคลียร์เงิน ระบบหักกันให้ โอนครั้งเดียว",
    /** A bill already in a payment: no tick box. */
    inPayment: "แจ้งว่าโอนแล้ว",
    tooMany: "เลือกได้ไม่เกิน 49 รายการต่อการโอนหนึ่งครั้ง ที่เหลือแยกโอนอีกครั้งได้",
    tooBig: "ยอดรวมเกินกว่าที่แอปรับได้ในการโอนครั้งเดียว ติ๊กให้น้อยลงแล้วแบ่งโอนหลายครั้ง",
    /** Refused as settlement_started, on any move, also with a sheet open when it started. */
    settlementStarted: "เริ่มเคลียร์เงินแล้ว จ่ายแยกตอนนี้ไม่ได้ ที่ยังไม่ยืนยันรวมอยู่ในรายการเคลียร์เงินแล้ว",
  },

  pay: {
    /** The receiver card's heading is SUC-87's; the amount and the pill sit under it. */
    to: "โอนให้ {name}",
    notSent: "ยังไม่โอน",
    sentPill: "แจ้งว่าโอนแล้ว",
    confirmedPill: "จ่ายแล้ว",
    sent: "โอนให้{name}แล้ว",
    sending: "กำลังแจ้ง…",
    itemsTitle: "รายการที่จ่ายรอบนี้",
    itemsLine: "จำนวนนี้ระบบคิดจากรายการที่ติ๊ก ที่ไม่ได้ติ๊กจะรวมตอนเคลียร์เงิน",
    /** After "โอนแล้ว". */
    waiting: "รอ{name}กดยืนยันว่าเงินเข้าแล้ว รายการถึงจะออกจากยอดของทั้งสองคน",
    itemsLineWaiting: "ระหว่างรอยืนยัน {n} รายการนี้แก้จำนวนเงินหรือคนที่หารไม่ได้",
    undo: "ยกเลิก “โอนแล้ว”",
    /** The receiver said it hasn't come in: the payment is back to "ยังไม่โอน". */
    notReceived: "{name}แจ้งว่าเงินยังไม่เข้า เช็กแล้วโอนอีกครั้ง หรือกดโอนแล้วใหม่",
  },

  cancel: {
    /** Sender, ghost button under "โอนให้{name}แล้ว". No confirm sheet. */
    button: "ยกเลิกการโอนนี้",
    help: "ยังไม่ได้โอนก็ยกเลิกได้ {n} รายการจะกลับไปให้ติ๊กใหม่ หรือรวมตอนเคลียร์เงิน",
    /** Receiver, on a payment that is not sent yet. */
    receiverLine: "{name}เลือกจ่ายรายการนี้แล้วแต่ยังไม่ได้โอน ยกเลิกได้ถ้าจะแก้รายการ",
    receiverButton: "ยกเลิกการโอนของ{name}",
    toastSender: "ยกเลิกแล้ว {n} รายการกลับไปรอจ่าย",
    toastReceiver: "ยกเลิกแล้ว แก้รายการนี้ได้อีกครั้ง",
    /** Shown to the receiver: the sender already pressed "โอนแล้ว". */
    refusedSent: "{name}แจ้งว่าโอนแล้ว ยกเลิกไม่ได้ เช็กเงินเข้าแล้วยืนยัน หรือกด “ยังไม่เข้า”",
    busy: "กำลังยกเลิก…",
  },

  /**
   * The sender confirms their own payment, as nobody else in the trip can confirm for a Name-only receiver (SUC-82's
   * solo case). Words: designer, PR #299 comment. The final step reuses `settlement.onBehalf.notYet`.
   */
  solo: {
    note: "ไม่มีใครในทริปยืนยันแทน{name}ได้ กดโอนแล้ว {n} รายการนี้จะออกจากยอดของคุณและ{name}เลย",
    button: "โอนแล้ว ยืนยันเลย",
    confirmTitle: "ยืนยันการโอนนี้เอง?",
    confirmBody: "{amount} ให้{name} ({n} รายการ) จะออกจากยอดของคุณและ{name} และแก้กลับไม่ได้ ประวัติจะบันทึกว่าไม่มีใครยืนยันแทนได้",
    confirm: "โอนแล้ว ยืนยัน",
    confirmedSub: "ยืนยันเมื่อ {when} · ไม่มีใครยืนยันแทนได้",
  },

  /** On a payment the Settlement cancelled, for the sender and the receiver alike. Worked out, never stored. */
  settlementNotice: "การโอนจ่ายแยกที่ยังไม่ยืนยันถูกยกเลิก รวมอยู่ในเคลียร์เงินแล้ว",

  /** The Side expense detail: why its amount and split can't change. Pills are `pay.sentPill` and `pay.confirmedPill`. */
  lock: {
    pending: "รายการนี้อยู่ในการโอนที่รอยืนยัน แก้จำนวนเงินหรือคนที่หารไม่ได้",
    paid: "รายการนี้จ่ายกันแล้ว แก้จำนวนเงินหรือคนที่หารไม่ได้",
  },

  /** The Side expense detail, under the amount of a share whose payment is confirmed (in place of "ต้องคืนคุณ"). */
  sharePaid: "คืนแล้ว",

  /** The receiver's confirm sheet, and the Trip home section "รอคุณยืนยัน". */
  confirm: {
    section: "รอคุณยืนยัน",
    rowTitle: "{name}แจ้งว่าโอนให้คุณแล้ว",
    rowSub: "จ่ายแยก {n} รายการ",
    title: "เงินจาก{name}เข้าหรือยัง",
    description: "เช็กในแอปธนาคารก่อน ยืนยันแล้ว {n} รายการนี้จะออกจากยอดของคุณและ{name}",
    yes: "เงินเข้าแล้ว ยืนยัน",
    no: "ยังไม่เข้า",
    busy: "กำลังยืนยัน…",
    toast: "ยืนยันแล้ว {n} รายการออกจากยอดของคุณและ{name}",
  },
} as const;
