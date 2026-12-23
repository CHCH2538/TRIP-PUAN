// SUC-113 (ADR 0014): a Trip with no pool money, and the bills only such a Trip has (a treat, a
// hidden bill). The money choice and the budget are in trip-money.ts. Its wording changes in these two files only.
// Thai terms: เลี้ยง = Treat, ซ่อน = Hidden bill, งบ = Budget, รายจ่าย = Side expense on a no-pool Trip.
export const noPool = {
  /** The tab and its screen. */
  spending: {
    tab: "รายจ่าย",
    title: "รายจ่าย",
    add: "เพิ่มรายจ่าย",
    addFirst: "จดรายจ่ายแรก",
    empty: "ยังไม่มีรายจ่าย",
    emptyBody: "ทุกคนในทริปจดได้ จดแล้วนับเลย",
    views: "มุมมอง",
    bills: "รายการ",
    chart: "กราฟ",
    total: "ใช้ไปทั้งหมด",
    personal: "รายจ่ายส่วนตัว",
    personalSub: "คนจดซ่อนไว้",
    /** A hidden bill in the list, for everyone but its payer. */
    hiddenRow: "รายจ่ายส่วนตัว",
    hiddenOwner: "ของ{name}",
    hiddenAnonymous: "ไม่บอกว่าใครจ่ายหรือจ่ายค่าอะไร",
    hiddenItem: "ไม่บอกว่าจ่ายค่าอะไร",
    /** The start of a row's second line: who paid. Short, so the row stays two lines high. */
    paidByMe: "ฉันจ่าย",
    paidByOther: "{name}จ่าย",
    /** The end of a row, for the payer or the sharers. */
    treat: "เลี้ยง",
    treatedBy: "{name}เลี้ยง",
    mine: "ของตัวเอง",
    hiddenMine: "ซ่อนอยู่",
    /** Under the day chart: the hidden bills are in no day. */
    dayPersonal: "ไม่รวมรายจ่ายส่วนตัว {amount}",
    /** The category chart's summary: a pool Trip's, without "tap a category". */
    chartSummary: "{count} หมวด · รวม {total}",
    lockedEmpty: "ไม่มีใครจดรายจ่ายไว้",
    toast: { added: "บันทึกรายจ่ายแล้ว", deleted: "ลบรายจ่ายแล้ว" },
    chartPersonalNote: "รายจ่ายที่ซ่อนไว้รวมอยู่ในแถวเดียว ไม่บอกหมวด วัน หรือคนจ่าย",
    noChart: "ยังไม่มีรายจ่ายให้ดูเป็นกราฟ",
  },

  /** The bill form (S15) on a no-pool Trip. */
  form: {
    newTitle: "เพิ่มรายจ่าย",
    editTitle: "แก้รายจ่าย",
    save: "บันทึกรายจ่าย",
    who: "จ่ายให้ใครบ้าง",
    justMe: "แค่ฉัน",
    payBack: "คนอื่นต้องคืน",
    payBackOn: "แต่ละคนคืนส่วนของตัวเองให้คุณ",
    payBackOff: "คุณเลี้ยง ไม่มีใครต้องคืน",
    hide: "ซ่อนจากคนอื่น",
    /** The switch is off: what is true now, before what hiding would do. */
    hideOff: "ตอนนี้ทุกคนในทริปเห็นว่าคุณจ่ายและจ่ายค่าอะไร",
    /** Exactly what others will see: the server refuses a save whose text is out of date. */
    hideAmount: "คนอื่นเห็นแค่จำนวนเงิน ไม่เห็นว่าใครจ่ายหรือจ่ายค่าอะไร",
    hideOwner: "คนอื่นเห็นจำนวนเงินและเห็นว่าเป็นของคุณ แต่ไม่เห็นว่าจ่ายค่าอะไร",
    guessable: "ทริปนี้มีอีกคนเดียวที่จดได้ เขาเดาได้ว่าเป็นของคุณ",
    hideChanged: "แบบงบของทริปเพิ่งเปลี่ยน คนอื่นจะเห็นต่างจากที่บอกไว้ อ่านใต้ปุ่มซ่อนอีกครั้งแล้วค่อยบันทึก",
    unhideTitle: "เลิกซ่อนรายจ่ายนี้ไหม",
    unhideBody: "ถ้าเพิ่มคนอื่น ทุกคนในทริปจะเห็นว่าใครจ่ายและจ่ายค่าอะไร",
    unhideConfirm: "เลิกซ่อน แล้วเพิ่มคน",
    unhideCancel: "ซ่อนไว้เหมือนเดิม",
    lockedTreat: "มีคนกำลังจ่ายคืนรายการนี้อยู่ เลยเปลี่ยนเป็นเลี้ยงไม่ได้",
    /** Under the save button, on a bill that is not hidden. */
    footnote: "ทุกคนในทริปเห็นรายการนี้ และนับทันที",
    footnoteHidden: "นับในยอดที่ใช้ไปของทริปทันที",
  },

  /** One bill's page. */
  detail: {
    title: "รายจ่าย",
    treat: "เลี้ยง ไม่มีใครต้องคืน",
    onlyMine: "จ่ายให้ตัวเอง ไม่มีใครต้องคืน",
    hiddenAmount: "ซ่อนอยู่ คนอื่นเห็นแค่จำนวนเงิน",
    hiddenOwner: "ซ่อนอยู่ คนอื่นเห็นจำนวนเงินและเห็นว่าเป็นของคุณ แต่ไม่เห็นว่าจ่ายค่าอะไร",
    /** Under a Member's part of a treat, where "ต้องคืนบีม" would be. */
    nothingOwed: "ไม่ต้องคืน",
    manage: "จัดการรายการนี้",
    edit: "แก้รายจ่าย",
    delete: "ลบรายจ่าย",
    deleteSub: "ยอดที่ใช้ไปและยอดที่ต้องคืนจะคิดใหม่",
    deleteTitle: "ลบรายจ่าย “{title}”?",
    deleteBody: "รายจ่าย {amount} จะหายไปจากทริป ยอดที่ใช้ไปและยอดที่ต้องคืนจะคิดใหม่ให้เอง",
  },

  /** Trip home. */
  home: {
    recent: "รายจ่ายล่าสุด",
    seeAll: "ดูทั้งหมด",
    seeSpending: "ดูรายจ่ายทั้งหมด",
    /** The Settlement before it starts, where a pool Trip's names the Pool wallet. */
    settleBody: "ทริปจบแล้ว กดเริ่มเพื่อดูว่าใครต้องโอนให้ใคร แอปคิดให้โอนน้อยครั้งที่สุด",
  },

  /** Trip settings. */
  settings: {
    section: "เงินในทริป",
    mode: "วิธีจัดการเงิน",
    changeMode: "เปลี่ยนวิธีจัดการเงิน",
    modeSheetBody: "รายจ่ายที่จดไว้แล้วไม่เปลี่ยน มีผลกับรายจ่ายใหม่เท่านั้น",
    poolUsed: "มีรอบเก็บเงินหรือเงินเข้าออกกองกลางแล้ว เลยปิดกองกลางไม่ได้",
    poolOnNote: "เปิดแล้วเลือกคนถือเงินได้ที่หน้าสมาชิก รายจ่ายที่จดไว้และที่ซ่อนไว้อยู่เหมือนเดิม",
    save: "บันทึก",
    saving: "กำลังบันทึก…",
    saved: "เปลี่ยนวิธีจัดการเงินแล้ว",
    failed: "บันทึกไม่สำเร็จ ลองอีกครั้ง",
    creatorOnly: "คนสร้างทริปเป็นคนตั้ง",
  },

  /** The Join page, where a pool Trip says "เห็นรอบเก็บเงิน กองกลาง และยอด". */
  join: "เข้าร่วมแล้วจะเห็นรายจ่ายและยอดของทริป และจดรายจ่ายได้เลย",

  /** Balance pages: the empty state on a no-pool Trip. */
  balance: {
    empty: "ยังไม่มีรายการที่ต้องคืนกัน",
    emptyBody: "รายจ่ายที่เลี้ยงหรือจ่ายให้ตัวเองไม่นับในยอดนี้",
    /** The Members screen, where a pool Trip explains the Pool wallet line. */
    help: "ใครจ่ายแทนเพื่อนได้คืน ใครใช้ส่วนของเพื่อนต้องจ่าย รวม\u2060กัน\u2060แล้ว\u2060เป็น\u00a0฿0",
    phase: "คิดจากรายจ่ายที่จดไว้ถึงตอนนี้",
    seeSpending: "ดูรายจ่าย",
    /** The hero's equation and the rows, where a pool Trip says จ่ายแยก. */
    /** The row on the Trip home. */
    rowSub: "จ่ายแทนคนอื่น − ส่วนที่ต้องหาร",
    paidForOthers: "จ่ายแทนคนอื่น",
    transfers: "โอนคืนกันแล้ว",
    paidSub: "{total} หาร {count} คน",
    paidBy: "{name}จ่าย",
    /** Before the payer's name on the same line. */
    shareSub: "{total} หาร {count} คน",
    sent: "โอนคืน{name}",
    received: "{name}โอนคืน",
    transferSub: "รายจ่าย {count} รายการ",
    transferWord: "โอนคืน",
  },

  /** The delete-Trip sheet. {amount}: every bill logged. */
  deleteSpent: "รายจ่ายที่จดไว้ {amount}",
  deleteRecords: "การโอนคืนกัน และประวัติการแก้ไข",

  /** The LINE bot. A group reads these too: no name and no amount (SUC-77). */
  bot: {
    alt: "ทริปนี้ไม่เก็บเงินกองกลาง ดูรายจ่ายในแอป",
    title: "ทริปนี้ไม่เก็บเงินกองกลาง",
    body: "ดูและจดรายจ่ายได้ในแอป",
    button: "ดูรายจ่าย",
    noSlip: "ทริปนี้ไม่เก็บเงินกองกลาง เลยไม่ต้องส่งสลิปที่นี่",
    linked: "พาไปดูและจดรายจ่ายในแอป ทริปนี้ไม่เก็บเงินกองกลาง",
    helpAlt: "ทริปป่วนตอบคำเหล่านี้: {keywords} · ทริปนี้ไม่เก็บเงินกองกลาง",
  },
};
