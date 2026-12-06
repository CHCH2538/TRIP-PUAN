// Balance (SUC-24): one Member's Balance and where it comes from, and every Member's Balance on S16.
// Thai terms: ยอด = Balance, กองกลาง = Pool wallet, รอบเก็บเงิน = Collection, สลิป = Slip,
// เคลียร์เงิน = Settlement, ลงตัวแล้ว = a Balance of ฿0 (เคลียร์แล้ว only after Settlement).
// Balances stay in the app: never in the LINE group or a share card.
export const balance = {
  title: {
    viewer: "ยอดของฉัน",
    other: "ยอดของ{name}",
  },

  /** The sign always comes with one of these words, never colour alone. */
  word: {
    owed: "ได้คืน",
    owes: "ต้องจ่าย",
    even: "ลงตัวแล้ว",
  },

  /** Before any expense is shared, a positive Balance is only what was paid in: no sign, no "ได้คืน" (as the home row). */
  paidOnly: {
    word: "จ่ายเข้าแล้ว",
    note: "ยังไม่มีรายจ่ายให้หาร",
  },

  hero: {
    /** "จ่ายเข้า ฿10,000 + สำรองจ่าย ฿1,200 − ส่วนที่ต้องหาร ฿8,920 − คืนก่อนเคลียร์ ฿500 = +฿1,780"; terms at ฿0 are left out. */
    paidIn: "จ่ายเข้า",
    /** Approved Advances they paid (SUC-22). */
    advances: "สำรองจ่าย",
    /** Side expenses they paid, less their own share (SUC-23). */
    sideExpensesPaid: "จ่ายแยกแทนคนอื่น",
    shares: "ส่วนที่ต้องหาร",
    /** SUC-85, signed. */
    sidePayments: "โอนจ่ายแยก",
    /** What the Money holder paid them back on their Advances before the Settlement. */
    repaid: "คืนก่อนเคลียร์",
  },

  phase: {
    open: "ยอดเปลี่ยนได้จนจบทริป ทุกครั้งที่มีคนจ่ายเข้าหรือมีรายจ่ายที่หาร",
    settling: "ทริปจบแล้ว ยอดนี้ใช้คิดว่าใครต้องโอนให้ใครตอนเคลียร์เงิน",
    closed: "ปิดทริปแล้ว ยอดนี้แก้ไขไม่ได้",
  },

  pending: {
    title: "รอยืนยัน {amount} ยังไม่นับ",
    body: "สลิปที่ส่งแล้ว รอ{holder}เช็กเงินเข้าบัญชีแล้วกดยืนยัน พอยืนยันแล้วจะนับในยอดนี้",
  },

  list: {
    title: "ที่มาของยอด",
    poolLog: "บันทึกกองกลาง",
  },

  row: {
    payment: "จ่ายรอบที่\u00a0{number}",
    paymentSub: "เข้ากองกลาง",
    /** A confirmed payment with no Collection (a Slip sent in chat while none was open). */
    poolPayment: "โอนเข้ากองกลาง",
    poolPaymentSub: "ส่งสลิปในแชท · {date}",
    /** "อาหาร · ฿5,940 หาร 6 คน" */
    shareSub: "{category} · {total} หาร {count} คน",
    in: "จ่ายเข้า",
    out: "ส่วนที่ต้องหาร",
    /** Their own approved Advance: "เดินทาง · หาร 6 คน". */
    advanceSub: "{category} · หาร {count} คน",
    advance: "สำรองจ่าย",
    /** Their share of an approved Advance: "ต้นสำรองจ่าย · ฿600 หาร 6 คน". */
    advanceShareSub: "{name}สำรองจ่าย · {total} หาร {count} คน",
    /** SUC-84, an own-money cost counts like an approved Advance, with its own words (designer, PR 292). */
    ownMoney: "จ่ายเงินตัวเอง",
    ownMoneyShareSub: "{name}จ่ายเงินตัวเอง · {total} หาร {count} คน",
    /** The Money holder paid them back early; the sub is the Advance's title. */
    payback: "คืนเงินสำรองจ่าย",
    paidBack: "คืนก่อนเคลียร์",
    /** SUC-84: the Money holder took money back from the Pool wallet. */
    takeBack: "เอาเงินคืนจากกองกลาง",
    takeBackSub: "ค่าที่จ่ายเงินตัวเองไปก่อน",
    /** SUC-97: the sub line of a pay-back or take-back whose Advance or own-money cost was deleted. */
    deletedAdvance: "สำรองจ่ายที่ลบไปแล้ว",
    deletedOwnMoneyCost: "รายจ่ายเงินตัวเองที่ลบไปแล้ว",
    /** A Side expense they paid: "จ่ายแยก · ฿300 หาร 3 คน". */
    sideExpenseSub: "จ่ายแยก · {total} หาร {count} คน",
    sideExpensePaid: "จ่ายแทน",
    /** Their share of someone else's Side expense: "กายจ่ายแยก · ฿90 หาร 3 คน". */
    sideExpenseShareSub: "{name}จ่ายแยก · {total} หาร {count} คน",
    /** SUC-85, a confirmed Side payment. */
    sidePaymentSent: "โอนจ่ายแยกให้{name}",
    sidePaymentReceived: "{name}โอนจ่ายแยกให้คุณ",
    sidePaymentSub: "จ่ายแยก {count} รายการ",
    sidePaymentWord: "โอนจ่ายแยก",
  },

  empty: {
    title: "ยังไม่มีรายการ",
    viewer: "พอคุณจ่ายเข้ากองกลาง หรือมีรายจ่ายที่หารกับคุณ จะขึ้นที่นี่",
    other: "พอ{name}จ่ายเข้ากองกลาง หรือมีรายจ่ายที่หารกับ{name} จะขึ้นที่นี่",
  },

  // S16 with Balances.
  summary: {
    help: "ยอดสุทธิ = เงินที่ออกไป − ส่วนที่ต้องหาร · บวกคือได้คืน ลบคือต้องจ่าย",
    /** Nobody has a share yet: every figure is money paid in. */
    helpNoShares: "ยังไม่มีรายจ่ายให้หาร ยอดตอนนี้คือเงินที่แต่ละคนจ่ายเข้า",
    /** Added to `help` when some rows have no share yet. */
    helpPaidOnly: "ยอดที่ไม่มี + หรือ − คือเงินที่จ่ายเข้า ยังไม่มีรายจ่ายที่หารกับคนนั้น",
    nothingRecorded: "ยังไม่มีรายการเงิน",
    pool: "เงินในกองกลาง",
    poolSub: "ยอดทุกคนรวมกันเท่ากับเงินที่เหลือในกองกลาง",
    shortfall: "เงินกองกลางขาด",
    shortfallSub: "ยอดทุกคนรวมกันติดลบเท่ากับที่ขาด",
  },
};
