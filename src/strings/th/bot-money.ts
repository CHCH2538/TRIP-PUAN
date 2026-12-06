// The bot's money replies (SUC-18), from docs/design/bot-replies-v1.html: A pool card ("กองกลาง"),
// B status ("ใครจ่ายแล้ว" / "สถานะ"), C Balance ("ยอดของฉัน"). Builders: src/server/line/cards/money.ts.
// Group rule (SUC-77, src/domain/group-disclosure.ts): a group reply carries no Member name and no ฿ figure.
// The keywords that trigger these live in bot.ts (dev's file).
export const botMoney = {
  kicker: "ทริปป่วน · {name}",
  openInApp: "เปิดในแอป",
  /** "จ่ายแล้ว 5 จาก 6 คน", "จ่ายครบ 6 จาก 6 คน": the count is always in words, never only a bar. */
  paidCount: "จ่ายแล้ว {paid} จาก {count} คน",
  paidAll: "จ่ายครบ {paid} จาก {count} คน",
  dueOpen: "ภายใน {date}",
  /** Once the due date has passed. Neutral on purpose: no overdue word (เลยกำหนด, ค้าง) in a LINE group. */
  duePassed: "ครบกำหนดเมื่อ {date}",

  // A: pool card. Goes to groups too, so a group card's Pool log rows carry no amounts.
  pool: {
    title: "กองกลาง",
    /** The label over the big amount: before any spending, with spending, during a Shortfall. */
    nowCollecting: "มีอยู่ตอนนี้",
    left: "กองกลางเหลือ",
    now: "กองกลางตอนนี้",
    shortfallTitle: "เงินกองกลางขาด {amount}",
    shortfallBody: "คนถือเงินออกเงินตัวเองไปก่อน คิดรวมตอนเคลียร์เงิน",
    collect: "เก็บเงิน",
    collectOpen: "รอบที่เปิดอยู่",
    collectAll: "เก็บเงินทุกรอบ",
    collectDone: "ครบแล้ว",
    collectNone: "ยังไม่มีรอบเก็บเงิน",
    /** After the collected amount: "฿50,000 จาก ฿60,000". */
    ofTarget: " จาก {amount}",
    spent: "ใช้ไปแล้ว",
    noSpending: "ยังไม่มีรายจ่าย",
    /** The folded row after the top 3 categories. Never "อื่นๆ": that is a real category. */
    moreCategories: "อีก {count} หมวด",
    log: "ล่าสุดในกองกลาง",
    logCount: "{count} รายการ",
    logEmpty: "ยังไม่มีรายการ",
    in: "เข้า",
    out: "ออก",
    altHead: "กองกลางทริป “{name}” {label} {amount}",
    altShortfall: "เงินกองกลางขาด {amount} (คนถือเงินออกไปก่อน)",
    altCollect: "{label} {count} ({collected} จาก {target})",
    altSpent: "ใช้ไป {amount}",
    // The group card (SUC-77, designer 12277): no Member name and no ฿ figure, so these carry counts only.
    /** Under the title: the open Collection due first, "ค่าที่พัก · ภายใน 15 ม.ค.". */
    heroLabel: "{collection} · {due}",
    /** Under the title once no Collection is open: "เก็บเงินทุกรอบ · ครบแล้ว". */
    heroDone: "{label} · {done}",
    /** Another open Collection, as a row: "รอบที่ 2 · จ่ายแล้ว 1 จาก 6 คน". */
    otherOpen: "{collection} · {count}",
    /** Pool log rows. Payments of one Collection on one day, by the round number, never who. */
    paidRow: "จ่ายรอบที่\u00a0{number} · {count} คน",
    /** A Pool expense in a group: the word alone, never its typed title, category or amount. */
    expenseRow: "รายจ่าย",
    /** An Advance paid back from the Pool wallet: never who got it. */
    payBack: "คืนเงินสำรองจ่าย",
    /** A Shortfall in words, never by how much. */
    shortTitle: "เงินกองกลางไม่พอ",
    shortBody: "คนถือเงินออกเงินตัวเองไปก่อน คิดรวมตอนเคลียร์เงิน ดูยอดในแอป",
    altGroupHead: "กองกลางทริป “{name}”",
    altExpenses: "รายจ่าย {count} รายการ",
    altShort: "เงินกองกลางไม่พอ คนถือเงินออกไปก่อน ดูยอดในแอป",
  },

  // B: status, who has paid each open Collection.
  status: {
    title: "ใครจ่ายแล้ว",
    perPerson: "คนละ {amount}",
    /** v1 Collections have one amount; when amounts differ the card never shows one Member's. */
    perPersonVaries: "แต่ละคนจ่ายไม่เท่ากัน",
    collected: "เก็บได้ {amount}",
    latest: "ล่าสุด: {by}ยืนยันของ{name} {time}",
    unpaid: "ยังไม่จ่าย",
    /** 1:1 only: the Money holder sees everyone's, a Member their own. Elsewhere under ยังไม่จ่าย. Reason stays in the app. */
    rejected: "สลิปไม่ผ่าน ส่งใหม่ได้",
    waiting: "รอ{name}ตรวจ",
    /** The Money holder reading about their own queue. */
    waitingMine: "รอตรวจ",
    paid: "จ่ายแล้ว",
    groupCount: "{label} · {count} คน",
    openCollection: "ดูรอบเก็บเงินในแอป",
    /** 1:1 with the Money holder only, never in a group. */
    approvals: "{count} รายการรออนุมัติ",
    approvalsSlips: "สลิปของ{names}",
    approvalsMixed: "สลิป {slips} · รายจ่าย {expenses}",
    none: "ตอนนี้ไม่มีรอบเก็บเงินที่เปิดอยู่",
    last: "รอบล่าสุด",
    lastPaid: "จ่ายแล้ว",
    lastPaidValue: "{paid} จาก {count} คน",
    alt: "ใครจ่ายแล้ว · {label} ({per} {due}): {count}",
    altMany: "ใครจ่ายแล้ว {count} รอบที่เปิดอยู่",
    altLatest: "ล่าสุด {by}ยืนยันของ{name} {time}",
    altApprovals: "{count} รายการรออนุมัติ",
    altNone: "ตอนนี้ไม่มีรอบเก็บเงินที่เปิดอยู่",
    altLast: "รอบล่าสุด {label} {count}",
    /** Group (SUC-77): each open Collection by its paid count. The button to who paid, and the Slips waiting. */
    namesInApp: "ดูว่าใครจ่ายแล้วในแอป",
    waitingSlips: "รอคนถือเงินตรวจ {count} สลิป",
    altCount: "ใครจ่ายแล้ว · {label} ({due}): {count}",
  },

  // C: Balance. Figures only in a 1:1 chat; a group gets a short reply with no amount.
  // ฿0 is ลงตัวแล้ว; after Settlement the sub line (settledOn) says เคลียร์เงินครบ.
  balance: {
    title: "ยอดของ{name}",
    owe: "ต้องจ่าย",
    owed: "ได้คืน",
    clear: "ลงตัวแล้ว",
    asOf: "ณ {date} ยังเปลี่ยนได้จนจบทริป",
    settledOn: "เคลียร์เงินครบเมื่อ {date}",
    paidIn: "จ่ายเข้ากองกลาง",
    advances: "สำรองจ่าย",
    /** Side expenses they paid for others (จ่ายแยก, outside the Pool wallet). */
    sideExpenses: "จ่ายแยกแทนคนอื่น",
    share: "ส่วนที่ต้องหาร",
    settlement: "โอนตอนเคลียร์เงิน",
    total: "ยอด",
    alt: "ยอดของ{name} ทริป “{trip}”: {amount} {word} · {rows}",
    altClear: "ยอดของ{name} ทริป “{trip}”: ฿0 ลงตัวแล้ว",
    // Stage 1: no Pool expense yet, so no Balance: what they paid in and their Collections.
    paidInSoFar: "จ่ายเข้ากองกลางแล้ว",
    noExpenses: "ยังไม่มีรายจ่าย ยอดได้คืนหรือต้องจ่ายจะเริ่มคิดเมื่อมีรายจ่าย",
    collectionPaid: "จ่ายแล้ว",
    collectionOwes: "ต้องจ่าย {amount}",
    /** Their own rejected Slip, 1:1 only. The reason stays in the app (S10). */
    collectionRejected: "สลิปไม่ผ่าน",
    /** A Slip was sent and the Money holder has not confirmed it yet: not owed, not paid. */
    collectionWaiting: "รอตรวจสลิป",
    viewSlip: "ดูสลิปที่ไม่ผ่าน",
    pay: "จ่ายเข้ากองกลาง",
    altPre: "ยอดของ{name} ทริป “{trip}”: จ่ายเข้ากองกลางแล้ว {amount} · ยังไม่มีรายจ่าย",
    altPreOwes: "{label} ต้องจ่าย {amount} ภายใน {date}",
    altPreRejected: "{label} สลิปไม่ผ่าน ส่งใหม่ได้",
    altPreWaiting: "{label} ส่งสลิปแล้ว รอตรวจ",
    // In a group: no amount anywhere, the altText included (it shows in the chat list).
    groupTitle: "ดูยอดในแอปได้เลย",
    groupBody: "ในกลุ่มไม่แสดงยอดของใคร",
    groupHint: "เปิดในแอป หรือพิมพ์ “ยอดของฉัน” ในแชทส่วนตัวกับทริปป่วน",
    groupAlt: "ยอดของแต่ละคนไม่แสดงในกลุ่ม · เปิดในแอป หรือพิมพ์ “ยอดของฉัน” ในแชทส่วนตัวกับทริปป่วน",
  },
};
