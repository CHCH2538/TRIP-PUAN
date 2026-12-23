// SUC-113 (ADR 0014): how a Trip handles money, and its budget. Its own area, apart from no-pool.ts, because
// Create Trip and Trip settings need only this much of it (SUC-108).
export const tripMoney = {
  /** The money choice: Create Trip and Trip settings. */
  mode: {
    question: "ทริปนี้จัดการเงินยังไง",
    pool: "เก็บเงินกองกลาง",
    poolSub: "ทุกคนโอนเข้าบัญชีเดียว แล้วจ่ายจากกองกลาง",
    log: "ไม่เก็บเงิน จดรายจ่าย",
    logSub: "ใครจ่ายก่อนก็จดไว้ แล้วค่อยเคลียร์กัน",
    treat: "ฉันจ่ายให้ทุกคน",
    treatSub: "จดไว้ดูว่าใช้ไปเท่าไหร่ ไม่มีใครต้องคืน",
    /** Create Trip, under the budget row. */
    createNote: "ทุกคนในทริปจดรายจ่ายได้ และเปิดเก็บเงินกองกลางทีหลังได้ในตั้ง\u2060ค่า\u2060ทริป",
  },

  budget: {
    title: "งบ",
    none: "ไม่ตั้ง",
    sheetTitle: "งบของทริป",
    sheetBody: "ใช้เกินงบได้ แอปแค่บอกให้รู้",
    question: "ตั้งงบแบบไหน",
    types: {
      none: { label: "ไม่ตั้งงบ", example: "เห็นแค่ยอดที่ใช้ไป" },
      trip: { label: "งบรวมของทริป", example: "ทุกคนเห็นเลขเดียวกัน เช่น งบ 20,000 ใช้ไป 12,000 เหลือ\u00a08,000" },
      split: { label: "แบ่งงบรายคน", example: "เช่น งบ 20,000 แบ่ง 4 คน คนละ 5,000" },
      private: { label: "งบส่วนตัว", example: "แต่ละคนตั้งงบของตัวเอง เห็นคนเดียว" },
    },
    amount: { trip: "งบรวม", split: "งบรวมที่จะแบ่ง", private: "งบของฉัน (ไม่ใส่ก็ได้)" },
    amountHelp: {
      split: "เริ่มจากแบ่งเท่ากัน แก้ของแต่ละคนได้ในตั้งค่าทริป",
      private: "คนอื่นไม่เห็นตัวเลขนี้",
    },
    save: "ใช้งบนี้",
    saving: "กำลังบันทึก…",
    saved: "บันทึกงบแล้ว",
    /** A split budget in Trip settings: one amount per Member. */
    parts: "ส่วนของแต่ละคน",
    partOf: "งบของ{name}",
    equal: "แบ่งเท่ากัน",
    left: "เหลือให้แบ่งอีก {amount}",
    over: "แบ่งเกินไป {amount}",
    even: "แบ่งครบพอดี",
    /** Shown when the type changes on a Trip that has one. */
    typeChange: "เปลี่ยนแบบงบแล้ว งบที่แต่ละคนมีอยู่จะถูกล้าง รายจ่ายอยู่ครบเหมือนเดิม",
    /** The slim line on top of รายจ่าย, and the Trip home. */
    spent: "ใช้ไป {spent}",
    line: "ใช้ไป {spent} จาก {budget}",
    of: "งบ {budget}",
    remaining: "เหลือ {amount}",
    overBy: "เกินงบ {amount}",
    myPart: "ส่วนของฉัน",
    myOwn: "งบส่วนตัวของฉัน",
    myOwnHint: "เห็นคนเดียว",
    setMine: "ตั้งงบของฉัน",
    editMine: "แก้งบของฉัน",
    mineTitle: "งบส่วนตัวของฉัน",
    mineBody: "เห็นคนเดียว นับเฉพาะเงินที่คุณออกเองจริงๆ เว้นว่างไว้ถ้าไม่อยากตั้ง",
    perPerson: "งบรายคน",
    /** Others' bills hidden before the budget was split: in nobody's part. */
    personalLine: "รายจ่ายส่วนตัวที่ไม่บอกว่าของใคร",
    notShared: "ยังไม่ได้แบ่งงบให้",
    errors: {
      required: "ใส่จำนวนเงิน",
      invalid: "ใส่เป็นตัวเลข เช่น 20,000",
      too_small: "ใส่จำนวนเงินมากกว่า ฿0",
      parts: "ส่วนของทุกคนต้องรวมกันเท่ากับงบ",
      membersChanged: "สมาชิกในทริปเปลี่ยนไป",
      membersChangedBody: "ยังไม่ได้บันทึกงบ โหลดรายชื่อล่าสุดแล้วแบ่งอีกครั้ง",
      membersChangedAction: "โหลดข้อมูลล่าสุด",
      failed: "บันทึกงบไม่สำเร็จ ลองอีกครั้ง",
    },
  },
};
