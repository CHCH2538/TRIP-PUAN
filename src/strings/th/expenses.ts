// Pool expenses (SUC-20): Add and edit expense (S11), Expense detail (S13) and the delete step.
// Thai terms: รายจ่าย (Pool expense), กองกลาง (Pool wallet), คนถือเงิน (Money holder), หาร (split),
// หมวด (category), บันทึกกองกลาง (Pool log), ประวัติการแก้ไข (Change history).
export const expenses = {
  viewer: "{name} (ฉัน)",
  /** One generic line for `{ ok: false, error: "failed" | "forbidden" }`. */
  failed: "บันทึกไม่สำเร็จ ลองอีกครั้ง",
  /** `{ ok: false, error: "closed" }`: the Trip was Closed while the form was open. */
  closed: "ทริปนี้ปิดแล้ว เพิ่ม แก้ไข หรือลบรายการเงินไม่ได้",
  /** `invalid` / `version` / `changed`: someone saved this Pool expense after the edit sheet opened (SUC-57). */
  changed: {
    title: "มีคนแก้รายจ่ายนี้ก่อนคุณบันทึก",
    body: "การแก้ของคุณยังไม่ได้บันทึก โหลดข้อมูลล่าสุด แล้วแก้อีกครั้งจากข้อมูลนั้น",
    action: "โหลดข้อมูลล่าสุด",
  },

  /** The six categories every Trip starts with, by `defaultKey`. Added ones carry their own name. */
  categories: {
    food: "อาหาร",
    drinks: "เครื่องดื่ม",
    stay: "ที่พัก",
    transport: "เดินทาง",
    activities: "กิจกรรม",
    other: "อื่นๆ",
  },

  /** "หาร 6 คน · คนละ ฿990", or "หาร 4 คน · คนละ ฿14.85–฿14.86" when the satang don't divide evenly. */
  split: {
    even: "หาร {count} คน · คนละ {amount}",
    uneven: "หาร {count} คน · คนละ {min}–{max}",
  },

  form: {
    titleNew: "เพิ่มรายจ่าย",
    titleEdit: "แก้ไขรายจ่าย",
    amountLabel: "จำนวนเงิน",
    amountHelp: "ใส่จำนวนเงินทั้งหมดของรายการนี้ แล้วจะหารให้เอง",
    /** Over the Pool wallet: allowed, not an error. */
    overPool: "เกินเงินกองกลาง {amount} {holder}จะออกเงินตัวเองไปก่อน",
    titleLabel: "รายการ",
    titlePlaceholder: "เช่น ค่าอาหารเย็น",
    dateLabel: "วันที่จ่าย",
    categoryLabel: "หมวด",
    categoryRemembered: "เลือกไว้ให้ตามหมวดที่ใช้ล่าสุด",
    addCategory: "เพิ่มหมวด",
    newCategoryLabel: "ชื่อหมวดใหม่",
    newCategoryHelp: "ทุกคนในทริปเลือกหมวดนี้ได้ · ไม่เกิน 40 ตัวอักษร",
    newCategorySubmit: "เพิ่ม",
    newCategoryAdding: "กำลังเพิ่ม…",
    newCategoryCancel: "ยกเลิก",
    categoryAdded: "เพิ่มหมวด “{name}” แล้ว ทุกคนในทริปเลือกได้",
    /** A name the Trip already has (spaces and case ignored): that one is chosen instead. */
    categoryDuplicate: "มีหมวดนี้แล้ว เลือก “{name}” ให้แล้ว",
    categoryIssues: {
      required: "ใส่ชื่อหมวด",
      too_long: "ชื่อหมวดยาวไป ใช้ไม่เกิน 40 ตัวอักษร",
      duplicate: "มีหมวดนี้แล้ว",
      failed: "เพิ่มหมวดไม่สำเร็จ ลองอีกครั้ง",
      other: "เช็กชื่อหมวดอีกครั้ง",
    },
    splitLabel: "หารกับ",
    splitAll: "ทุกคน ({count})",
    splitSome: "เลือกคน",
    pickMembers: "เลือกคนที่หารด้วย",
    picked: "เลือกแล้ว {count} จาก {total} คน",
    noteLabel: "หมายเหตุ (ไม่ใส่ก็ได้)",
    footnoteNew: "ทุกคนในทริปเห็นรายการนี้ในบันทึกกองกลาง เป็นเงินออก",
    footnoteEdit: "การแก้ไขจะอยู่ในประวัติการแก้ไขที่ทุกคนเห็น",
    submitNew: "บันทึกรายจ่าย",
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
        invalid: "ใส่เป็นตัวเลข เช่น 1,500",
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
        /** MAX_SPLIT_MEMBERS (pool-expenses.ts): one save can hold this many shares at most. */
        too_big: "หารได้ไม่เกิน 98 คนต่อรายการ แยกเป็นหลายรายการแทน",
      },
      other: "เช็กช่องนี้อีกครั้ง",
    },
  },

  /** One-time toasts after a Server Action redirects. */
  toast: {
    added: "บันทึกรายจ่ายแล้ว",
    /** No title: the URL would have to carry it, and anyone could put words in a link. */
    deleted: "ลบรายจ่ายแล้ว",
    edited: "บันทึกการแก้ไขแล้ว",
  },

  detail: {
    title: "รายจ่าย",
    fromPool: "จ่ายจากกองกลาง",
    counted: "หักจากกองกลางแล้ว",
    edited: "แก้ไขแล้ว",
    recordedBy: "บันทึกโดย",
    recordedByValue: "{name} · {time}",
    category: "หมวด",
    spentOn: "วันที่จ่าย",
    paidFrom: "จ่ายจาก",
    pool: "กองกลาง",
    split: "หารกับ",
    splitAll: "ทุกคน ({count})",
    /** Charged to some Members: their names, "นุ่น, บอม, กาย". */
    nameSeparator: ", ",
    perPerson: "คนละ",
    note: "หมายเหตุ",
    shares: "ส่วนของแต่ละคน",
    history: "ดูประวัติการแก้ไขของรายการนี้",
    manage: {
      title: "จัดการรายจ่ายนี้",
      edit: "แก้ไขรายจ่าย",
      delete: "ลบรายจ่าย",
      deleteSub: "เงินจะกลับเข้ากองกลาง",
    },
  },

  /** The confirm step. Change history keeps the expense. */
  delete: {
    title: "ลบรายจ่าย {title}?",
    body: "เงิน {amount} จะกลับเข้ากองกลาง และยอดของคนที่หารจะเปลี่ยน ยังดูได้ในประวัติการแก้ไข",
    confirm: "ลบรายจ่ายนี้",
    cancel: "ยกเลิก",
    close: "ปิด",
    deleting: "กำลังลบ…",
    /** The viewer can no longer manage money in this Trip. */
    forbidden: "ลบรายการนี้ไม่ได้แล้ว เพราะตอนนี้คุณไม่ได้เป็นคนจัดการเงินของทริป",
  },
} as const;
