// Trip home (SUC-15, ui-v1 S06a–S06d): the Pool wallet, my Collections, who has paid, my Balance.
// Thai terms: กองกลาง = Pool wallet, บันทึกกองกลาง = Pool log, รอบเก็บเงิน = Collection, ยอดของฉัน = my Balance,
// ลงตัวแล้ว = a Balance of ฿0 (เคลียร์แล้ว only after Settlement), กำหนดการ = Itinerary.
export const tripHome = {
  switcher: "สลับทริป ตอนนี้: {name}",
  meta: "{destination} · {dates} · {count} คน",
  chip: {
    preTrip: "ก่อนเดินทาง · อีก {days} วัน",
    preTripTomorrow: "ก่อนเดินทาง · พรุ่งนี้",
    trip: "ระหว่างทริป · วันที่ {day} จาก {days}",
    settling: "ช่วงเคลียร์เงิน",
    closed: "ปิดทริปแล้ว",
  },
  moneyHolder: "คนถือเงิน",

  hero: {
    pool: "กองกลาง",
    poolLeft: "กองกลางเหลือ",
    myBalance: "ยอดของฉัน",
    closed: "ปิดทริปแล้ว {date}",
    closedValue: "ทุกคนเหลือ {amount}",
    collected: "เก็บแล้ว {collected} จากเป้า {target}",
    noMoney: "ยังไม่มีเงินเข้า",
    spent: "ใช้ไป {spent} จาก {collected}",
    shortfall: "ขาด {amount}",
    owes: "ต้องจ่าย",
    owed: "ได้คืน",
    even: "ลงตัวแล้ว",
    /**
     * The progress bar's own short name. The line under it already says the amounts, so the bar
     * doesn't repeat them to screen readers (C-24): "เก็บเงินเข้ากองกลาง, 67%".
     */
    progress: {
      collected: "เก็บเงินเข้ากองกลาง",
      spent: "ใช้เงินกองกลาง",
    },
  },

  banner: {
    waitingTitle: "สลิปรอคนถือเงินตรวจ",
    waitingBody: "{holder}จะเช็กเงินเข้าบัญชีแล้วกดยืนยัน ผลจะขึ้นที่หน้านี้ ไม่ต้องจ่ายซ้ำ",
    shortfallTitle: "เงินกองกลางขาด {amount}",
    shortfallBody: "ใช้ไปมากกว่าที่เก็บ {holder} (คนถือเงิน) ออกเงินตัวเองไปก่อน คิดรวมตอนเคลียร์เงิน",
    /** Under the Shortfall Banner, Trip creator and Money holder only: opens a new Collection to cover it. */
    topUp: "เก็บเงินเพิ่ม",
  },

  collections: {
    title: "รอบเก็บเงิน",
    /** The Collections head link for the Trip creator and the Money holder, once a Collection exists. */
    newRound: "เก็บเงินรอบใหม่",
    /** Under the Collections head when no Collection is left to pay (Trip creator and Money holder only). */
    allPaid: "ทุกคนจ่ายครบทุกรอบแล้ว",
    due: "ภายใน {date}",
    mine: "ของฉัน",
    pill: {
      unpaid: "ยังไม่จ่าย",
      overdue: "เลยกำหนด",
      rejected: "สลิปไม่ผ่าน",
      left: "เหลือ {amount}",
      waiting: "รอคนถือเงินตรวจ",
      paid: "จ่ายแล้ว",
    },
    note: {
      partial: "จ่ายแล้ว {amount}",
      waiting: "ส่งสลิปแล้ว {date} · {holder}เป็นคนตรวจ",
      slip: "{name}ยืนยันแล้ว {date}",
      manual: "{name}บันทึกเอง {date}",
      over: "เกินมา {amount} เก็บไว้ในยอด",
    },
    pay: "จ่าย {amount}",
    payEarly: "จ่ายรอบที่\u00a0{number} ก่อน {amount}",
    payRest: "จ่ายที่เหลือ {amount}",
    resend: "ส่งสลิปใหม่",
    exempt: "ไม่ต้องจ่ายรอบนี้",
    paidCount: "จ่ายแล้ว {paid} จาก {count} คน",
    empty: {
      title: "ยังไม่มีรอบเก็บเงิน",
      body: "เริ่มเก็บเงินเข้ากองกลาง แล้วแชร์ในกลุ่ม LINE ให้ทุกคนกดจ่ายได้เลย",
      start: "เริ่มเก็บเงิน",
      invite: "ชวนเพื่อน",
      wait: "รอคนสร้างทริปหรือคนถือเงินเริ่มเก็บเงิน แล้วจะเห็นว่าต้องจ่ายเท่าไรที่นี่",
    },
  },

  whoPaid: {
    title: "ใครจ่ายแล้ว · {name}",
    count: "จ่ายแล้ว {paid} จาก {count} คน",
    all: "ดูทั้งหมด",
    viewer: "{name} (ฉัน)",
    /** The visible line under a name, so these two never look like unpaid (C-23). */
    waiting: "รอตรวจ",
    /** Short so it stays on one line in the 375px grid; screen readers hear status.partial instead. */
    partial: "ไม่ครบ",
    status: {
      paid: "จ่ายแล้ว",
      unpaid: "ยังไม่จ่าย",
      partial: "จ่ายบางส่วน",
      waiting: "รอคนถือเงินตรวจ",
    },
  },

  balance: {
    title: "ยอดของฉัน",
    sub: "จ่ายเข้า − ส่วนที่ต้องหาร",
    subNoShares: "จ่ายเข้าแล้ว · ยังไม่มีรายจ่ายให้หาร",
    owed: "ได้คืน",
    owes: "ต้องจ่าย",
    even: "ลงตัวแล้ว",
  },

  poolLog: {
    title: "บันทึกกองกลาง",
    all: "ดูทั้งหมด",
    emptyPreTrip: "ยังไม่มีเงินเข้า พอมีคนจ่าย รายการจะขึ้นที่นี่",
    empty: "ยังไม่มีรายการในกองกลาง",
  },

  /** The "วันนี้" row on ของฉัน (Trip phase, when today has Itinerary items). A time stays with its title. */
  today: {
    title: "วันนี้",
    item: "{title}\u00a0{time}",
    join: " · ",
  },

  /** The "เพิ่มรายจ่าย" button on ของฉัน and its sheet (`?add=1`). Each option shows only when its own flag allows it. */
  addExpense: {
    button: "เพิ่มรายจ่าย",
    title: "เพิ่มรายจ่าย",
    pool: { title: "จ่ายจากกองกลาง", sub: "ใช้เงินกองกลางจ่าย หารทุกคนหรือบางคน" },
    advance: { title: "ฉันออกเงินให้กองกลางไปก่อน", sub: "สำรองจ่าย · กองกลางคืนให้ทีหลัง" },
    side: { title: "จ่ายแยก ไม่ผ่านกองกลาง", sub: "เช่น ฉันจ่ายค่าแท็กซี่ให้ 3 คน" },
    /** Shown when the Pool option is hidden. {holder}: the Money holder, or the Trip creator while there is no Trip account. */
    poolByHolder: "จ่ายจากกองกลาง: {holder} (คนถือเงิน) เป็นคนเพิ่ม",
    /** The same line while there is no Trip account (SUC-86): the Trip creator adds them, with no Money holder role yet. */
    poolByCreator: "จ่ายจากกองกลาง: {creator} เป็นคนเพิ่ม",
  },

  closed: {
    collected: "เก็บเข้ากองกลาง",
    spent: "ใช้ไปทั้งหมด",
    poolLog: "บันทึกกองกลาง",
    poolLogSub: "ดูได้อย่างเดียว",
    members: "สมาชิกและยอด",
    membersSub: "{count} คน",
    locked: "ทริปปิดแล้ว แก้ไขข้อมูลไม่ได้",
  },

  tabs: {
    mine: "ของฉัน",
    pool: "กองกลาง",
    plan: "แผน",
    members: "สมาชิก",
  },
};
