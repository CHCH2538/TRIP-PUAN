// Pool log (SUC-14): every movement into and out of the Pool wallet (S12), and the change history.
// Thai terms: บันทึกกองกลาง (Pool log), กองกลาง (Pool wallet), รอบเก็บเงิน (Collection), คนถือเงิน (Money holder),
// รายจ่าย (Pool expense), ประวัติการแก้ไข (Change history). ยอด is the Balance only: a plain amount is จำนวนเงิน or เงิน.
// Spacing: a name placeholder joins the Thai word next to it ("{name}ยืนยันสลิป"), except a name that can
// carry the viewer's "(ฉัน)" ({name} in row.payment, every {actor}): a space keeps the bracket off the verb.
export const poolLog = {
  title: "บันทึกกองกลาง",
  viewer: "{name} (ฉัน)",

  totals: {
    in: "เข้า",
    out: "ออก",
    left: "เหลือ",
    shortfall: "ขาด",
  },
  historyLink: "ประวัติการแก้ไข",

  search: {
    label: "ค้นหาในบันทึกกองกลาง",
    placeholder: "สมาชิก รอบ หรือรายจ่าย",
    submit: "ค้นหา",
    clear: "ล้างคำค้น",
  },

  filters: {
    label: "ตัวกรอง",
    /** The accessible name of a chip that is on: "สมาชิก: นุ่น เปลี่ยนตัวกรอง". */
    chosen: "{filter}: {value} เปลี่ยนตัวกรอง",
    member: { chip: "สมาชิก", title: "กรองตามสมาชิก", all: "ทุกคน" },
    collection: { chip: "รอบเก็บเงิน", title: "กรองตามรอบเก็บเงิน", all: "ทุกรอบ" },
    date: { chip: "วันที่", title: "กรองตามวันที่", all: "ทุกวัน" },
    /** SUC-84: the digest card's window, 20:00 to 20:00 Bangkok. A link chip that is on; one tap clears it. */
    window: { label: "ช่วงเวลา", chip: "{from} 20:00 – {to} 20:00", clear: "ช่วงเวลา: {value} กดเพื่อล้าง" },
    /** Stage 2: a row of three link chips; the one that is on is filled and ticked. */
    dir: { label: "เงินเข้าหรือออก", all: "ทั้งหมด", in: "เงินเข้า", out: "เงินออก" },
    category: { chip: "หมวด", title: "กรองตามหมวด", all: "ทุกหมวด" },
  },

  match: {
    count: "{count} รายการ",
    in: "เข้า {amount}",
    out: "ออก {amount}",
    none: "ไม่พบรายการ",
    clear: "ล้างตัวกรอง",
  },

  empty: {
    title: "ยังไม่มีเงินเข้าออก",
    body: "เงินที่คนถือเงินยืนยันว่าได้รับ และรายจ่ายจากกองกลาง จะขึ้นที่นี่",
  },
  noMatch: {
    title: "ไม่พบรายการที่ตรงกัน",
    titleSearch: "ไม่พบ “{q}”",
    body: "ลองล้างตัวกรองหรือเปลี่ยนคำค้น",
    /** When only a search is on (no filter chip): nothing to say about filters (C-12). */
    bodySearch: "ลองค้นด้วยคำอื่น",
    clear: "ล้างตัวกรอง",
  },
  more: "ดูเพิ่ม",

  /** SUC-102: the กองกลาง tab's Collections (รอบเก็บเงิน) above the log. The name is the Collection's own, so a named one keeps it. */
  rounds: {
    title: "รอบเก็บเงิน",
    /** "เก็บเงินรอบที่ 1 · 15 ม.ค." */
    row: "{name} · {date}",
    /** A no-break space keeps the number with คน at 375px. */
    paid: "จ่ายแล้ว {paid} จาก {count}\u00a0คน",
    /** The head link for the Trip creator and the Money holder. */
    newRound: "เก็บเงินรอบใหม่",
    empty: "ยังไม่มีรอบเก็บเงิน",
  },
  /** SUC-102: what sits beside the Pool wallet and never moves it. */
  outside: {
    title: "นอกกองกลาง",
    side: { title: "จ่ายแยก", sub: "{count} รายการ" },
    advances: { title: "สำรองจ่ายของฉัน", sub: "กองกลางคืนให้ทีหลัง" },
  },

  row: {
    /** A no-break space keeps the number with รอบที่ at 375px. */
    payment: "{name} จ่ายรอบที่\u00a0{number}",
    slip: "{name}ยืนยันสลิป",
    manual: "{name}บันทึกเอง",
    edited: "แก้ไขแล้ว",
    /** A Pool expense's second line: "อาหาร · หาร 6 คน". */
    split: "หาร {count} คน",
    /** SUC-22: an approved Advance paid back before the Settlement. A space: {name} may carry "(ฉัน)". */
    advancePayback: "คืนเงินสำรองจ่ายให้ {name}",
    advancePaybackFor: "“{title}”",
    in: "เงินเข้า",
    out: "เงินออก",
    /** SUC-84: an own-money cost. It is no money moving, so the end says what it is instead of in or out. */
    ownMoneyEnd: "เงินตัวเอง",
    /** The second line: "{name} จ่ายเงินตัวเอง". A space: {name} may carry "(ฉัน)". */
    ownMoneyBy: "{name} จ่ายเงินตัวเอง",
    /** The pill where a Receipt pill would be (designer, Jira SUC-84 12360). */
    noReceipt: "ไม่มีใบเสร็จ",
    /** SUC-84: the Money holder took money back from the Pool wallet (designer, Jira SUC-84 12353). Money out. */
    takeBack: "{name} เอาเงินคืนจากกองกลาง",
  },
  /** SUC-84: what the Pool wallet owes a Member for their own-money costs. */
  owed: {
    /** Designer, Jira SUC-84 12289. */
    title: "กองกลางติดเงิน{name}",
    costs: "จ่ายเงินตัวเอง {count} รายการ",
    /** Designer, Jira SUC-84 12360: a second line while any cost in the box has no Receipt. */
    noReceipt: "ไม่มีใบเสร็จ {count} รายการ",
    notHolder: "คืนให้ตอนเคลียร์เงิน",
    /** SUC-84, the holder's own box (designer, Jira SUC-84 12353): the second line, and the button under it. */
    holderCosts: "จ่ายเงินตัวเอง {count} รายการ · ยังไม่ออกจากกองกลาง",
    takeBack: "เอาคืนจากกองกลาง",
    /** In place of the button's help while the Pool wallet holds nothing: the button is off. */
    takeBackNone: "กองกลางไม่มีเงินให้เอาคืนตอนนี้",
    /** In place of the button once the Settlement has started. */
    settlementStarted: "เริ่มเคลียร์เงินแล้ว ที่เหลือรวมอยู่ในรายการเคลียร์เงินแล้ว",
  },
  /**
   * SUC-84, the take-back sheet (designer, Jira SUC-84 12353 and 12360, and PR #294 comment 7454903838).
   */
  takeBack: {
    title: "เอาเงินคืนจากกองกลาง",
    description: "เงินกองกลางอยู่ในบัญชีของทริปที่คุณถืออยู่ บันทึกนี้บอกทุกคนว่าคุณเอาเงินส่วนนี้คืนแล้ว",
    amountLabel: "เอาคืนเท่าไร",
    /** Under the field: the most it takes. */
    help: "เอาคืนได้สูงสุด {max}",
    /** The same, when the Pool wallet is what holds it back. */
    helpWallet: "เอาคืนได้สูงสุด {max} เท่าที่กองกลางมี",
    /** The three lines under it. */
    owes: "กองกลางติดเงินคุณ",
    wallet: "กองกลางมีอยู่",
    left: "กองกลางจะเหลือ",
    /** In place of `left` when the Pool wallet holds less than is owed: what is still owed after this. */
    leftShort: "เหลือคืนตอนเคลียร์เงิน",
    submit: "บันทึกว่าเอาคืนแล้ว {amount}",
    submitPlain: "บันทึกว่าเอาคืนแล้ว",
    saving: "กำลังบันทึก…",
    cancel: "ยกเลิก",
    /** Over the limit. */
    over: "เอาคืนได้ไม่เกิน {max}",
    errorSummary: "แก้ช่องจำนวนก่อนบันทึก",
    issues: {
      amount: {
        required: "ใส่จำนวนที่เอาคืน",
        invalid: "ใส่เป็นตัวเลข เช่น 800",
        too_small: "ใส่จำนวนมากกว่า ฿0",
      },
      other: "เช็กช่องนี้อีกครั้ง",
    },
    /** The refusal once the Settlement has started (designer, Jira SUC-84 12353). */
    settling: "เริ่มเคลียร์เงินแล้ว เอาคืนจากกองกลางไม่ได้ ที่เหลือรวมอยู่ในรายการเคลียร์เงินแล้ว",
    footnote: "ทุกคนเห็นรายการนี้ในบันทึกกองกลาง เป็นเงินออก",
    failed: "บันทึกไม่สำเร็จ ลองอีกครั้ง",
    closed: "ทริปนี้ปิดแล้ว เอาเงินคืนจากกองกลางไม่ได้",
    forbidden: "ทำรายการนี้ไม่ได้แล้ว เอาเงินคืนจากกองกลางได้เฉพาะคนที่ถือเงินของทริปตอนนี้",
    /** Toast after saving. */
    saved: "บันทึกแล้ว เอาเงินคืนจากกองกลาง",
  },
  method: {
    transfer: "โอน",
    cash: "เงินสด",
  },

  history: {
    title: "ประวัติการแก้ไข",
    note: "ทุกการเพิ่ม แก้ไข และลบในทริปนี้ ทั้งรายการเงิน สมาชิก ลิงก์เชิญ และรายละเอียดทริป รวมถึงรายการในกำหนดการที่แก้หรือลบผ่านแอป AI ประวัตินี้แก้ไขหรือลบไม่ได้",
    only: "เฉพาะ: {subject}",
    showAll: "ดูทั้งหมด",
    empty: {
      title: "ยังไม่มีประวัติการแก้ไข",
      body: "เมื่อมีคนเพิ่ม แก้ไข หรือลบรายการเงิน จะขึ้นที่นี่",
    },
    more: "ดูเพิ่ม",
    deleted: "ลบแล้ว",
    collection: "เก็บเงินรอบที่\u00a0{number}",
    payment: {
      createSlip: "{actor} ยืนยันสลิปของ{member}",
      createManual: "{actor} บันทึกการจ่ายของ{member}",
      edit: "{actor} แก้ไขการจ่ายของ{member}",
      delete: "{actor} ลบการจ่ายของ{member}",
      subject: "การจ่ายของ{member} · {collection}",
    },
    // SUC-84. {payer}: who paid, named only when someone else added, edited or deleted it, so a reader never
    // takes the payer for the actor (designer, PR 292).
    ownMoneyCost: {
      create: "{actor} เพิ่มรายจ่ายที่จ่ายเงินตัวเอง “{title}”",
      edit: "{actor} แก้ไขรายจ่ายที่จ่ายเงินตัวเอง “{title}”",
      delete: "{actor} ลบรายจ่ายที่จ่ายเงินตัวเอง “{title}”",
      createFor: "{actor} เพิ่มรายจ่ายที่{payer}จ่ายเงินตัวเอง “{title}”",
      editFor: "{actor} แก้ไขรายจ่ายที่{payer}จ่ายเงินตัวเอง “{title}”",
      deleteFor: "{actor} ลบรายจ่ายที่{payer}จ่ายเงินตัวเอง “{title}”",
      subject: "รายจ่ายที่จ่ายเงินตัวเอง “{title}”",
    },
    /**
     * SUC-84 (designer, Jira SUC-84 12353): the Money holder took money back from the Pool wallet. A space
     * after {actor}: it may carry "(ฉัน)". The title says all, so the row has no fields.
     */
    takeBack: {
      create: "{actor} เอาเงินคืนจากกองกลาง {amount}",
      /** The "only" filter's subject. */
      subject: "เอาเงินคืนจากกองกลาง {amount}",
    },
    expense: {
      create: "{actor} เพิ่มรายจ่าย “{title}”",
      edit: "{actor} แก้ไขรายจ่าย “{title}”",
      delete: "{actor} ลบรายจ่าย “{title}”",
      subject: "รายจ่าย “{title}”",
    },
    collectionChange: {
      create: "{actor} เริ่ม{collection}",
      edit: "{actor} แก้ไข{collection}",
      /** SUC-106: the edit changed only amounts (the Trip creator lowered them). */
      lower: "{actor} ลดจำนวนเงินใน{collection}",
      delete: "{actor} ลบ{collection}",
    },
    // SUC-61. {member} can carry "(ฉัน)", so it ends the title or takes a space after it.
    member: {
      create: "{actor} เพิ่มสมาชิก {member}",
      delete: "{actor} ลบ{member}ออกจากทริป",
      /** No actor: the person who joined is the subject. */
      joined: "{member} เข้าร่วมทริปด้วยลิงก์เชิญ",
    },
    /** No actor: the app cancelled it, like `member.joined`. No fields. */
    holderRequest: {
      cancelled: "คำขอให้{member}เป็นคนถือเงินถูกยกเลิก เพราะมีเงินผ่านกองกลางแล้ว",
      subject: "คนถือเงิน",
    },
    inviteLink: {
      create: "{actor} สร้างลิงก์เชิญใหม่",
      turnOff: "{actor} ปิดลิงก์เชิญ",
      subject: "ลิงก์เชิญ",
    },
    slip: {
      reject: "{actor} กดไม่ผ่านสลิปของ{member}",
      subject: "สลิปของ{member}",
    },
    transfer: {
      sent: "{actor} แจ้งว่าโอนให้{member} แล้ว",
      // SUC-82. {receiver}: the Name-only Member; {payer}: who paid them.
      sentUndone: "{actor}ยกเลิก “โอนแล้ว” ที่แจ้ง{receiver}",
      receivedOnBehalf: "{actor}ยืนยันแทน{receiver}ว่าได้รับเงินจาก{payer} {amount}",
      soloClose: "{actor}โอนให้{receiver}แล้ว เคลียร์เอง เพราะไม่มีใครยืนยันแทนได้",
      subject: "โอนให้{member}",
    },
    // SUC-85: a Side payment's life. Words from Jira SUC-85 comments 12290 and 12383. Where the actor is the
    // sender or the receiver, only the other one is named. Confirmed for a Name-only receiver reuses `transfer`.
    sidePayment: {
      created: "{actor} เลือกโอนจ่ายแยกให้{receiver} {amount} · {n} รายการ",
      sent: "{actor} แจ้งว่าโอนจ่ายแยกให้{receiver} {amount} · {n} รายการ",
      sentUndone: "{actor} ยกเลิก “โอนแล้ว” ให้{receiver} {amount}",
      confirmed: "{actor} ยืนยันว่าได้รับจาก{sender} {amount}",
      notReceived: "{actor} แจ้งว่าเงินจาก{sender}ยังไม่เข้า {amount}",
      notReceivedOnBehalf: "{actor} แจ้งแทน{receiver}ว่าเงินจาก{sender}ยังไม่เข้า {amount}",
      cancelledBySender: "{actor} ยกเลิกการโอนจ่ายแยกให้{receiver} {amount} · {n} รายการ",
      cancelledByReceiver: "{actor} ยกเลิกการโอนจ่ายแยกจาก{sender} {amount} · {n} รายการ",
      cancelledOnBehalf: "{actor} ยกเลิกแทน{receiver} การโอนจ่ายแยกจาก{sender} {amount} · {n} รายการ",
      allCancelled: "การโอนจ่ายแยกที่ยังไม่ยืนยัน {count} ครั้งถูกยกเลิก เพราะเริ่มเคลียร์เงินแล้ว รวมอยู่ในเคลียร์เงินแล้ว",
      subject: "โอนจ่ายแยก {sender} → {receiver}",
    },
    // SUC-79: the Trip creator changed the Trip's name, destination or dates. The title says old and new.
    tripDetails: {
      name: "{actor} เปลี่ยนชื่อทริปจาก “{old}” เป็น “{new}”",
      destination: "{actor} เปลี่ยนที่หมายจาก {old} เป็น {new}",
      dates: "{actor} เปลี่ยนวันที่ทริปจาก {old} เป็น {new}",
      subject: "รายละเอียดทริป",
    },
    // SUC-89: an Itinerary item deleted or edited through an AI app. {title}: the title it had before.
    // The fields under a delete keep what it held; under an edit, each changed field before and after.
    itineraryItem: {
      edit: "{actor} แก้ไข “{title}” ในกำหนดการ",
      delete: "{actor} ลบ “{title}” ออกจากกำหนดการ",
      subject: "กำหนดการ “{title}”",
    },
    fields: {
      amount: "จำนวนเงิน",
      amountPerMember: "เงินต่อคน",
      memberAmount: "{name}ต้องจ่าย",
      receivedDate: "วันที่ได้รับ",
      dueDate: "ครบกำหนด",
      method: "วิธีจ่าย",
      name: "ชื่อรอบ",
      note: "หมายเหตุ",
      title: "รายการ",
      spentOn: "วันที่จ่าย",
      category: "หมวด",
      chargedTo: "หารกับ",
      // SUC-89: a deleted Itinerary item's day, time and map link.
      itemDate: "วัน",
      itemTime: "เวลา",
      mapUrl: "ลิงก์แผนที่",
    },
    /** A chargedTo side that is every Member, and the separator between names: "หารกับ: ทุกคน → นุ่น, บอม, กาย". */
    chargedAll: "ทุกคน",
    nameSeparator: ", ",
    blank: "ว่าง",
    /** SUC-106: a Member lowered to ฿0, after the amount: "฿0 (ไม่ต้องจ่าย)". */
    nothingToPay: "(ไม่ต้องจ่าย)",
    /** Screen reader sentences: the strike-through and the arrow are hidden from them. */
    sr: {
      edit: "{field} จาก {before} เป็น {after}",
      delete: "{field} ก่อนลบ {value}",
    },
    reasonFrom: "เหตุผลจาก{name}",
    /** Who made a change, when that Member has since been removed from the Trip. */
    removedMember: "{name} (ออกจากทริปแล้ว)",
  },
} as const;
