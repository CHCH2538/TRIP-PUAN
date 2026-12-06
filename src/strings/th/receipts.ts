// Receipts (SUC-21): the photo field in Add expense (S11), the full-screen view, the waiver by the
// Trip creator or Money holder, and the "ขาดใบเสร็จ" mark on rows and on Expense detail (S13).
// Thai terms: ใบเสร็จ (Receipt, never สลิป), ยกเว้น (waive), คนสร้างทริป (Trip creator),
// คนถือเงิน (Money holder), รายจ่ายกองกลาง (Pool expense).
export const receipts = {
  /** The field's label. A Side expense adds "(ไม่ใส่ก็ได้)", as the note field does. */
  label: "รูปใบเสร็จ",
  labelOptional: "รูปใบเสร็จ (ไม่ใส่ก็ได้)",

  field: {
    add: "แนบรูปใบเสร็จ",
    addSub: "ถ่ายรูป หรือเลือกจากคลังรูป",
    /** Pool expense (an Advance too): why it matters, and that it can wait. */
    helpPool: "รายจ่ายกองกลางต้องมีรูปใบเสร็จถึงจะครบ ยังไม่มีตอนนี้ แนบทีหลังได้",
    privacy: "เฉพาะคนในทริปนี้ที่เปิดดูรูปได้",
    attached: "แนบรูปแล้ว",
    uploading: "กำลังอัปโหลดรูป…",
    failed: "อัปโหลดรูปไม่สำเร็จ",
    failedBody: "รูปยังไม่ได้แนบ ลองอีกครั้ง หรือเลือกรูปอื่น",
    retry: "ลองอีกครั้ง",
    replace: "เปลี่ยนรูป",
    remove: "เอารูปออก",
    /** The thumbnail is a button: it opens the full-screen view. */
    view: "ดูรูปใบเสร็จเต็มจอ",
    /** Codes dev may return for the picture (ActionIssue path "receipt"). */
    issues: {
      too_big: "รูปใหญ่เกินไป เลือกรูปที่เล็กกว่า 20 MB",
      not_image: "ไฟล์นี้ไม่ใช่รูป เลือกรูปใบเสร็จ",
      other: "ใช้รูปนี้ไม่ได้ ลองรูปอื่น",
    },
  },

  viewer: {
    title: "รูปใบเสร็จ",
    /** The image's alt: which expense it belongs to. */
    alt: "รูปใบเสร็จของ {title}",
    close: "ปิดรูปใบเสร็จ",
    failed: "โหลดรูปไม่ได้",
    failedBody: "อาจเป็นเพราะสัญญาณเน็ต รูปใบเสร็จยังเก็บไว้ครบ ไม่ได้หายไป",
    /** The button under it: loads the same photo again, in place. */
    failedAction: "โหลดรูปอีกครั้ง",
  },

  /** No Receipt and no waiver on a Pool expense: incomplete, said in words. */
  missing: {
    /** On rows (Pool log, lists). Up to four words. */
    pill: "ขาดใบเสร็จ",
    title: "รายการนี้ยังไม่ครบ",
    body: "รายจ่ายกองกลางต้องมีรูปใบเสร็จ หรือให้คนสร้างทริปหรือคนถือเงินยกเว้นให้",
  },

  waived: {
    /** The line every Member sees on the expense. */
    line: "ไม่มีใบเสร็จ · {name} ยกเว้นให้",
    when: "ยกเว้นเมื่อ {time}",
    undo: "ยกเลิกการยกเว้น",
    undoing: "กำลังยกเลิก…",
    undoHelp: "ถ้ายกเลิก รายการนี้จะกลับไปขาดใบเสร็จจนกว่าจะแนบรูป",
    undoFailed: "ยกเลิกไม่สำเร็จ ลองอีกครั้ง",
  },

  /** The confirm sheet, Trip creator or Money holder only. */
  waive: {
    open: "ยกเว้นใบเสร็จ",
    title: "ยกเว้นใบเสร็จรายการนี้?",
    points: [
      "รายการนี้จะครบโดยไม่ต้องมีรูปใบเสร็จ",
      // SUC-21 has no undo for a waiver: say so before it happens, and what still works.
      "ยกเลิกการยกเว้นไม่ได้ แต่ยังแนบรูปใบเสร็จทีหลังได้",
    ],
    /** Above a preview of the waived line. */
    everyone: "ทุกคนในทริปจะเห็นบนรายการนี้",
    confirm: "ยกเว้นใบเสร็จ",
    pending: "กำลังยกเว้น…",
    cancel: "ยกเลิก",
    close: "ปิด",
    forbidden: "เฉพาะคนสร้างทริปหรือคนถือเงินยกเว้นใบเสร็จได้",
    failed: "ยกเว้นไม่สำเร็จ ลองอีกครั้ง",
    /** Someone attached a Receipt while the sheet was open. */
    attached: "รายการนี้มีรูปใบเสร็จแล้ว ไม่ต้องยกเว้น",
  },

  /** The Receipt part of Expense detail (S13). */
  section: {
    title: "ใบเสร็จ",
    tapToView: "แตะรูปเพื่อดูเต็มจอ",
    /** A Side expense with no photo: never needed. */
    notNeeded: "รายการนี้ไม่ต้องมีใบเสร็จ",
    attach: "แนบรูปใบเสร็จ",
    /** Closes the attach sheet: the photo is already saved on pick. */
    close: "ปิด",
  },
} as const;
