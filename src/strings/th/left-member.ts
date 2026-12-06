// Left member (SUC-26). A Member with money recorded can't be removed: the Trip creator records that
// they left instead. Their payments stay in the Pool log and their Balance stays in the Settlement.
// Not a delete: no danger style, and the Trip creator can bring them back. Calm words, no blame.
export const leftMember = {
  /** On every row that names a Left member: Members list, pickers, Balance rows, Collections. */
  pill: "ออกจากทริปแล้ว",
  /** Where a pill can't go (plain-text lists, such as the Pool log's Member filter). */
  nameLeft: "{name} (ออกจากทริปแล้ว)",

  // The Member sheet (Trip creator).
  sheet: {
    markLeft: "บันทึกว่า{name}ออกจากทริป",
    markLeftSub: "ลบไม่ได้ เพราะมีรายการเงินแล้ว เงินและยอดของ{name}จะอยู่ครบ",
    cantLeave: "บันทึกว่าออกจากทริปไม่ได้",
    cantLeaveCreator: "คนสร้างทริปอยู่ในทริปเสมอ",
    cantLeaveHolder: "{name}เป็นคนถือเงิน ต้องอยู่จนเคลียร์เงินเสร็จ",
    cantLeavePending: "ยกเลิกคำขอให้{name}เป็นคนถือเงินก่อน",
    /** Under the name at the top of a Left member's sheet. */
    leftNote: "เงินและยอดของ{name}ยังอยู่ในทริป",
    bringBack: "เอา{name}กลับเข้าทริป",
    bringBackSub: "{name}จะกลับมาอยู่ใน “ทุกคน” ตอนหารรายจ่าย และในรอบเก็บเงินใหม่",
    bringBackPending: "กำลังเอากลับ…",
    /** SUC-54: in place of bring back, and the refusal if the screen was stale. */
    cantBringBackDeleted: "คนนี้ลบบัญชีแล้ว จึงเอากลับเข้าทริปไม่ได้",
  },

  // The confirm step. Two short lists: what changes from now on, and what stays.
  confirm: {
    title: "{name}ออกจากทริปแล้วใช่ไหม",
    changesHeading: "ต่อจากนี้",
    changes: [
      "รายจ่ายใหม่ที่หาร “ทุกคน” จะไม่รวม{name} ถ้าจำเป็นยังติ๊กเลือกเองได้",
      "รอบเก็บเงินใหม่จะไม่เก็บจาก{name}",
      "{name}ยังเปิดทริปดูยอดของตัวเองได้ แต่ดูได้อย่างเดียว",
    ],
    staysHeading: "ยังอยู่เหมือนเดิม",
    stays: [
      "เงินที่{name}จ่ายเข้ากองกลาง ยังอยู่ในบันทึกกองกลาง",
      "รายจ่ายที่หารกับ{name}ไปแล้ว ยังหารเท่าเดิม",
      "รอบเก็บเงินที่เปิดอยู่ เงินที่{name}ต้องจ่ายยังอยู่",
      "ยอดของ{name}ยังนับตอนเคลียร์เงิน",
    ],
    undo: "ถ้าบันทึกผิด เอา{name}กลับเข้าทริปได้ทุกเมื่อ",
    submit: "บันทึกว่าออกแล้ว",
    pending: "กำลังบันทึก…",
    cancel: "ยกเลิก",
  },

  toast: {
    marked: "บันทึกว่า{name}ออกจากทริปแล้ว",
    broughtBack: "{name}กลับเข้าทริปแล้ว",
  },

  // The Pool expense form's "หารกับ" (S11). ทุกคน means the Members now; Left members are ticked by hand.
  picker: {
    /** Under ทุกคน while the Trip has Left members. {names}: their names, joined. */
    allNote: "“ทุกคน” ไม่รวม{names} ที่ออกจากทริปแล้ว ถ้าจะหารด้วย กด “เลือก\u2060คน”",
    /** In เลือกคน, over the Left members' own group (also its label). */
    groupHelp: "คนที่ออกจากทริปแล้ว ไม่รวมใน “ทุกคน” ติ๊กเองถ้ารายการนี้ต้องหารด้วย",
  },

  /** New Collection (S07): Left members aren't asked to pay. {names}: their names, joined. */
  newCollectionNote: "รอบนี้ไม่เก็บจาก{names} ที่ออกจากทริปแล้ว",

  // The Left member's own view of the Trip: the top of each screen.
  banner: {
    title: "คุณออกจากทริปนี้แล้ว",
    body: "ดูได้อย่างเดียว เงินที่คุณจ่ายและยอดของคุณยังอยู่ และยังนับตอนเคลียร์เงิน",
    balance: "ยอดของฉัน",
    nothingRecorded: "ยังไม่มีรายการเงิน",
  },

  // What a Left member owes is paid to the Money holder by hand, who records it: they send no Slip.
  /** In place of the pay action, on a Collection (home row and detail) where they still owe. {name}: the Money holder. */
  payNote: "จ่ายให้{name}โดยตรง แล้ว{name}จะบันทึกให้",

  // The bot, 1:1 only (a group hears nothing). No Trip or Member names: the reply comes from a Slip image.
  bot: {
    /** A Left member sends a Slip image, or taps a Collection pick from before they left. */
    noSlip: "คุณออกจากทริปนี้แล้ว จึงส่งสลิปในแชตนี้ไม่ได้ ถ้ายังต้องจ่าย จ่ายให้คนถือเงินโดยตรง แล้วคนถือเงินจะบันทึกให้",
  },

  /** Names in one line: "บอม, นุ่น". */
  nameJoin: ", ",
};
