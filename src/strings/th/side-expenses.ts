// Side expenses (SUC-23): money one Member paid for some Members, outside the Pool wallet.
// Thai terms: จ่ายแยก (Side expense; draft term from docs/design/mood-concept.html, always with
// "ไม่ผ่านกองกลาง" nearby), กองกลาง (Pool wallet), บันทึกกองกลาง (Pool log), ยอด (Balance only),
// ได้คืน (owed), เคลียร์เงิน (Settlement), ประวัติการแก้ไข (Change history).
// A Side expense never shows in the Pool log and never changes the Pool wallet.
export const sideExpenses = {
  /** One generic line for `{ ok: false, error: "failed" }`. */
  failed: "บันทึกไม่สำเร็จ ลองอีกครั้ง",
  /** `{ ok: false, error: "closed" }`: the Trip was Closed while the form or sheet was open. */
  closed: "ทริปนี้ปิดแล้ว เพิ่ม แก้ไข หรือลบรายการเงินไม่ได้",
  /** `{ ok: false, error: "forbidden" }`: only the Member who recorded it may change it. */
  forbidden: "แก้ไขรายการนี้ไม่ได้ เฉพาะคนที่บันทึกเท่านั้นที่แก้ไขหรือลบได้",

  /** The outlined "between friends" block: on the form, the list and the detail. */
  note: {
    title: "จ่ายแยก ไม่ผ่านกองกลาง",
    body: "เงินที่สมาชิกจ่ายแทนกันเอง เงินในกองกลางไม่เปลี่ยน มีแค่ยอดของคนที่หารที่เปลี่ยน",
  },

  form: {
    titleNew: "บันทึกจ่ายแยก",
    titleEdit: "แก้ไขจ่ายแยก",
    paidBy: "คนจ่าย",
    /** The payer is always the person recording it: "นุ่น (ฉัน) จ่ายด้วยเงินตัวเอง". */
    paidByValue: "{name} จ่ายด้วยเงินตัวเอง",
    amountLabel: "จำนวนเงิน",
    amountHelp: "ใส่จำนวนเงินทั้งหมดที่จ่ายไป แล้วจะหารให้เอง",
    /** Under the split line, once there is one: what comes back to the payer. */
    owedBack: "อีก {count} คนต้องคืนคุณ รวม {amount}",
    /** Only the payer is ticked: nobody owes anything yet. */
    owedBackNone: "ยังไม่มีใครต้องคืนคุณ เลือกคนที่ใช้ด้วย",
    titleLabel: "รายการ",
    titlePlaceholder: "เช่น ค่านวด",
    categoryLabel: "หมวด",
    dateLabel: "วันที่จ่าย",
    splitLabel: "หารกับ",
    splitHelp: "เลือกทุกคนที่ใช้ รวมตัวคุณด้วยถ้าคุณใช้",
    pickAll: "เลือกทุกคน",
    pickClear: "ล้างที่เลือก",
    picked: "เลือกแล้ว {count} จาก {total} คน",
    left: "ออกจากทริปแล้ว",
    leftHelp: "คนที่ออกจากทริปแล้วยังหารรายการนี้อยู่ ถ้าเอาออก จะเลือกกลับมาไม่ได้อีก",
    noteLabel: "หมายเหตุ (ไม่ใส่ก็ได้)",
    footnoteNew: "ทุกคนในทริปเห็นรายการนี้ แต่ไม่อยู่ในบันทึกกองกลาง",
    footnoteEdit: "การแก้ไขจะอยู่ในประวัติการแก้ไขที่ทุกคนเห็น",
    submitNew: "บันทึกจ่ายแยก",
    submitEdit: "บันทึกการแก้ไข",
    saving: "กำลังบันทึก…",
    errorSummary: "แก้ {count} ช่องก่อนบันทึก",
    issues: {
      title: {
        required: "ใส่ชื่อรายการ",
        too_long: "ชื่อรายการยาวไป ใช้ไม่เกิน 80 ตัวอักษร",
      },
      amount: {
        required: "ใส่จำนวนเงิน",
        invalid: "ใส่เป็นตัวเลข เช่น 2,000",
        too_small: "ใส่จำนวนเงินมากกว่า ฿0",
      },
      spentOn: {
        required: "เลือกวันที่จ่าย",
        invalid: "เลือกวันจากปฏิทิน",
        future: "วันที่จ่ายต้องเป็นวันนี้หรือก่อนหน้า",
      },
      categoryId: {
        invalid: "เลือกหมวดอีกครั้ง",
      },
      note: {
        too_long: "หมายเหตุยาวไป ใช้ไม่เกิน 200 ตัวอักษร",
      },
      member: {
        too_small: "เลือกอย่างน้อย 1 คน",
        /** Only the payer was picked: nobody would owe anything. */
        only_payer: "เลือกคนอื่นด้วยอย่างน้อย 1 คน",
        too_big: "หารได้ไม่เกิน 98 คนต่อรายการ แยกเป็นหลายรายการแทน",
      },
      other: "เช็กช่องนี้อีกครั้ง",
    },
  },

  /** One-time toasts after a Server Action redirects. No title in the URL. */
  toast: {
    added: "บันทึกจ่ายแยกแล้ว",
    edited: "บันทึกการแก้ไขแล้ว",
    deleted: "ลบจ่ายแยกแล้ว",
  },

  /** The list screen, and the rows it shares with the Trip home section. */
  list: {
    title: "จ่ายแยก",
    add: "บันทึกจ่ายแยก",
    empty: {
      title: "ยังไม่มีจ่ายแยก",
      body: "ใครจ่ายแทนเพื่อนนอกกองกลาง เช่น ค่านวด บันทึกไว้ที่นี่ ยอดของทุกคนจะคิดให้เอง",
    },
    emptyClosed: {
      title: "ทริปนี้ไม่มีจ่ายแยก",
      body: "ไม่มีใครบันทึกจ่ายแยกไว้ก่อนปิดทริป",
    },
    locked: "ทริปปิดแล้ว ดูได้อย่างเดียว",
    more: "ดูเพิ่ม",
    row: {
      /** "จ่ายโดยบีม · หาร 5 คน". */
      paidBy: "จ่ายโดย{name}",
      split: "หาร {count}\u00a0คน",
      edited: "แก้ไขแล้ว",
      /** What the row means for the viewer, in words under the amount. */
      owedToMe: "ได้คืน {amount}",
      mine: "ส่วนของฉัน {amount}",
      notIn: "ไม่ได้หาร",
    },
  },

  /** The Trip home section. */
  section: {
    title: "จ่ายแยก",
    all: "ดูทั้งหมด",
    empty: "ยังไม่มีจ่ายแยก ใครจ่ายแทนเพื่อนนอกกองกลาง บันทึกไว้ที่นี่",
    add: "บันทึกจ่ายแยก",
  },

  detail: {
    title: "จ่ายแยก",
    kind: "จ่ายแยก",
    edited: "แก้ไขแล้ว",
    paidBy: "คนจ่าย",
    recordedAt: "บันทึกเมื่อ",
    spentOn: "วันที่จ่าย",
    category: "หมวด",
    paidFrom: "จ่ายจาก",
    paidFromValue: "เงินตัวเอง ไม่ผ่านกองกลาง",
    split: "หารกับ",
    /** The names, "บีม, ต้น, มายด์". */
    nameSeparator: ", ",
    perPerson: "คนละ",
    note: "หมายเหตุ",
    shares: "ส่วนของแต่ละคน",
    /** On the payer's own row, a pill; on everyone else's, the word under the amount. */
    payer: "คนจ่าย",
    payerOwn: "ส่วนของตัวเอง",
    /** "ต้องคืนบีม". */
    owes: "ต้องคืน{name}",
    /** The viewer paid: "ต้องคืนคุณ" reads better than their own name. */
    owesViewer: "ต้องคืนคุณ",
    settle: "รวมอยู่ในยอดของแต่ละคนแล้ว จ่ายคืนได้ระหว่างทริป หรือรวมตอนเคลียร์เงิน",
    history: "ดูประวัติการแก้ไขของรายการนี้",
    /** Everyone but the Member who recorded it. */
    onlyRecorder: "เฉพาะ{name}ที่บันทึกรายการนี้แก้ไขหรือลบได้",
    locked: "ทริปปิดแล้ว แก้ไขหรือลบรายการนี้ไม่ได้",
    manage: {
      title: "จัดการรายการนี้",
      edit: "แก้ไขจ่ายแยก",
      delete: "ลบจ่ายแยก",
      deleteSub: "ยอดของคนที่หารจะเปลี่ยนกลับ กองกลางไม่เปลี่ยน",
    },
  },

  /** The confirm step. Change history keeps it. */
  delete: {
    title: "ลบจ่ายแยก “{title}”?",
    body: "ยอดของ {count} คนที่หาร {amount} นี้จะเปลี่ยนกลับ กองกลางไม่เปลี่ยน ยังดูได้ในประวัติการแก้ไข",
    confirm: "ลบรายการนี้",
    cancel: "ยกเลิก",
    close: "ปิด",
    deleting: "กำลังลบ…",
  },
} as const;
