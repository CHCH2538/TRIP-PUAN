// Advances (SUC-22): a Member pays a trip cost with their own money and records it. Once the Money
// holder approves it (ADR 0009 section 5), the Pool wallet owes that Member the amount: cleared at the
// Settlement, or paid back earlier by the Money holder.
// Thai terms: สำรองจ่าย (Advance), กองกลาง (Pool wallet), คนถือเงิน (Money holder), คนสร้างทริป (Trip creator),
// ยอด (Balance), เคลียร์เงิน (Settlement), บันทึกกองกลาง (Pool log), ประวัติการแก้ไข (Change history),
// ใบเสร็จ (Receipt), หาร (split). "กองกลางติดเงิน{name}" says the Pool wallet owes them.
export const advances = {
  name: "สำรองจ่าย",
  viewer: "{name} (ฉัน)",
  /** One generic line for `failed`. */
  failed: "บันทึกไม่สำเร็จ ลองอีกครั้ง",
  /** `closed`: the Trip was Closed while the sheet was open. */
  closed: "ทริปนี้ปิดแล้ว เพิ่ม แก้ไข หรือลบรายการเงินไม่ได้",
  /** `forbidden`: approved meanwhile (the payer can't change it now), or the viewer lost the role. */
  forbidden: "ทำรายการนี้ไม่ได้แล้ว อนุมัติสำรองจ่าย หรือแก้สำรองจ่ายที่อนุมัติแล้ว ได้เฉพาะคนที่ถือเงินของทริปตอนนี้",

  /**
   * `invalid` / `version` / `changed`: someone edited it, decided it or recorded a pay-back after this
   * screen was opened. Nothing was saved; the person sees the latest before trying again.
   */
  changed: {
    title: "มีคนเปลี่ยนสำรองจ่ายนี้ก่อนคุณ",
    body: "มีคนแก้ อนุมัติ หรือคืนเงินรายการนี้หลังคุณเปิดหน้านี้ ที่คุณเพิ่งทำยังไม่ได้บันทึก โหลดข้อมูลล่าสุด ดูให้แน่ใจ แล้วค่อยทำอีกครั้ง",
    action: "โหลดข้อมูลล่าสุด",
  },

  /** One word per state, always beside its icon: never colour alone. */
  status: {
    pending: "รออนุมัติ",
    approved: "อนุมัติแล้ว",
    partlyPaidBack: "คืนแล้วบางส่วน",
    paidBack: "คืนเงินแล้ว",
    rejected: "ไม่อนุมัติ",
  },
  /** In place of `status.pending`, on a waiting Advance that nobody can approve (designer, Jira SUC-84 12360). */
  cantApprove: "อนุมัติไม่ได้",

  /** The "who paid" switch, first in both sheets for the Trip creator and the Money holder. */
  paidBySwitch: {
    label: "ใครจ่าย",
    pool: "จ่ายจากกองกลาง",
    own: "ฉันจ่ายเงินตัวเองไปก่อน",
  },

  /**
   * SUC-84: the "who paid" switch for the Money holder, whose own costs count at once (designer, Jira
   * SUC-84 12289 and 12360). The sub line says what taking it back looks like before and after the
   * Settlement starts.
   */
  paidFrom: {
    label: "จ่ายจาก",
    pool: "กองกลาง",
    own: "เงินตัวเอง",
    poolSub: "เงินออกจากกองกลางทันที",
    ownSubBefore: "กองกลางติดเงินคุณ เอาคืนได้ก่อนเริ่มเคลียร์เงิน",
    ownSubAfter: "กองกลางติดเงินคุณ คืนให้ในรายการเคลียร์เงิน",
  },

  form: {
    titleNew: "บันทึกสำรองจ่าย",
    titleEdit: "แก้ไขสำรองจ่าย",
    paidBy: "จ่ายโดย",
    ownMoney: "เงินตัวเอง",
    titlePlaceholder: "เช่น ค่าน้ำแข็ง",
    /** {holder}: the Money holder, who approves it (designer, Jira SUC-84 12289). */
    help: "นับเมื่อ{holder} (คนถือเงิน) อนุมัติ แล้วกองกลางจะติดเงินคุณเท่านี้ คืนให้ตอนเคลียร์เงิน",
    /** A Trip with no Trip account yet: {creator}, the Trip creator, holds the money for now (designer, Jira SUC-84 12353). */
    helpCreatorForNow: "นับเมื่อ{creator} (คนสร้างทริป ถือเงินไปก่อน) อนุมัติ แล้วกองกลางจะติดเงินคุณเท่านี้ คืนให้ตอนเคลียร์เงิน",
    /** Editing a rejected Advance sends it back to be approved. */
    editRejected: "แก้ตามเหตุผลแล้วบันทึก จะส่งไปรออนุมัติอีกครั้ง",
    /** The Money holder edits an approved Advance. */
    editApproved: "อนุมัติแล้ว แก้แล้วยอดของ{name}และคนที่หารจะเปลี่ยนทันที",
    footnoteNew: "ทุกคนในทริปเห็นสำรองจ่ายนี้ ยังไม่นับจนกว่าจะอนุมัติ",
    footnoteEdit: "การแก้ไขจะอยู่ในประวัติการแก้ไขที่ทุกคนเห็น",
    submitNew: "ส่งให้อนุมัติ",
    submitEdit: "บันทึกการแก้ไข",
    submitResend: "บันทึกและส่งให้อนุมัติอีกครั้ง",
    // SUC-84, the Money holder's own-money cost (designer, PR 292). The title is the Pool expense sheet's.
    titleOwn: "เพิ่มรายจ่าย",
    submitOwn: "บันทึกรายจ่าย",
    footnoteOwn: "ทุกคนในทริปเห็นรายการนี้ พร้อมจำนวนเงิน ใบเสร็จ และประวัติการแก้ไข ถ้าไม่แนบใบเสร็จ ทุกคนจะเห็นว่าไม่มี",
    /** The note under the form (designer, Jira SUC-84 12289 and 12360). {amount}: what it will owe them. */
    ownNote: {
      title: "นับทันที ไม่ต้องรออนุมัติ",
      bodyBefore: "กองกลางจะติดเงินคุณ {amount} เอาคืนจากกองกลางได้จนกว่าจะเริ่มเคลียร์เงิน ที่เหลือคืนให้ตอนเคลียร์เงิน",
      bodyAfter: "กองกลางจะติดเงินคุณ {amount} เริ่มเคลียร์เงินแล้ว จึงคืนให้ในรายการเคลียร์เงิน",
      /** Before an amount is typed. */
      bodyNoAmount: "กองกลางจะติดเงินคุณเท่าจำนวนที่ใส่",
    },
    /** `recordAdvance` refused the Money holder (they hold the money, so nobody could approve it). */
    holderRefused: "บันทึกเป็นสำรองจ่ายไม่ได้ เพราะตอนนี้คุณถือเงินของทริปเอง เลือกจ่ายจาก “เงินตัวเอง” แทน",
  },

  row: {
    /** "สำรองจ่าย · บีม · หาร 6 คน". */
    paidBy: "สำรองจ่าย · {name}",
    split: "หาร {count} คน",
  },

  detail: {
    title: "สำรองจ่าย",
    /** "สำรองจ่าย · เครื่องดื่ม". */
    kind: "สำรองจ่าย · {category}",
    explain: {
      /** {holder}: the Money holder, who approves it (designer, Jira SUC-84 12289). */
      pending: "ยังไม่นับในยอดของใคร รอ{holder} (คนถือเงิน) อนุมัติ",
      /** A Trip with no Trip account yet: {creator}, the Trip creator, holds the money for now (designer, Jira SUC-84 12353). */
      pendingCreatorForNow: "ยังไม่นับในยอดของใคร รอ{creator} (คนสร้างทริป ถือเงินไปก่อน) อนุมัติ",
      /** The payer's own. {approvers}: the approver's name. */
      pendingMine: "ยังไม่นับ รอ{approvers}อนุมัติ แก้หรือลบได้จนกว่าจะอนุมัติ",
      /**
       * The payer holds the Trip's money now, so nobody can approve it (designer, Jira SUC-84 12360: the
       * first sentence of each line; the rest names the own-money path and arrives with it).
       */
      pendingPayerHoldsMoney: "ยังไม่นับในยอดของใคร และอนุมัติไม่ได้ เพราะตอนนี้{payer}ถือเงินของทริปเอง",
      pendingMinePayerHoldsMoney: "สำรองจ่ายนี้อนุมัติไม่ได้ เพราะตอนนี้คุณถือเงินของทริปเอง",
      approved: "กองกลางติดเงิน{name} {amount} คืนให้ตอนเคลียร์เงิน",
      partlyPaidBack: "คืนแล้ว {paid} กองกลางยังติดเงิน{name} {left} คืนให้ตอนเคลียร์เงิน",
      paidBack: "คืนเงินให้{name}ครบแล้ว ไม่ต้องคืนตอนเคลียร์เงิน",
      rejected: "ไม่นับในยอดของใคร",
      rejectedMine: "ไม่นับในยอดของใคร แก้ตามเหตุผลแล้วส่งให้อนุมัติใหม่ หรือลบทิ้งได้",
    },
    /** The approver's words, on a rejected Advance: the payer, the Trip creator and the Money holder see it. */
    reasonFrom: "เหตุผลจาก{name}",
    paidBy: "จ่ายโดย",
    /** "บีม · เงินตัวเอง". */
    paidByValue: "{name} · เงินตัวเอง",
    recordedAt: "บันทึกเมื่อ",
    approvedBy: "อนุมัติโดย",
    rejectedBy: "ไม่อนุมัติโดย",
    /** "แพร · 4 เม.ย. 12:40 น.". */
    byValue: "{name} · {time}",
    spentOn: "วันที่จ่าย",
    category: "หมวด",
    split: "หารกับ",
    splitAll: "ทุกคน ({count})",
    nameSeparator: ", ",
    perPerson: "คนละ",
    note: "หมายเหตุ",
    shares: "ส่วนของแต่ละคน",
    /** Pending or rejected: the shares are what it will be, not what counts. */
    sharesNotCounted: "ยังไม่นับ จะหักจากยอดของแต่ละคนเมื่ออนุมัติ",
    /** SUC-84, an own-money cost with no Receipt (designer, Jira SUC-84 12360). Only while there is none. */
    noReceipt: {
      others: "ไม่มีใบเสร็จ · {name}ยังไม่ได้แนบใบเสร็จ รายจ่ายนี้นับแล้ว",
      mine: "ไม่มีใบเสร็จ · ทุกคนในทริปเห็นว่ารายจ่ายนี้ไม่มีใบเสร็จ แนบได้ทุกเมื่อ",
    },
    /** The pill on an own-money cost, in the detail and the lists, in place of "อนุมัติแล้ว" (designer, PR 292). */
    ownMoneyPill: "จ่ายเงินตัวเอง",
    ownMoneyExplain: "{name}จ่ายเงินตัวเองตอนถือเงินของทริป จึงนับทันที ไม่ต้องอนุมัติ กองกลางติดเงิน{name} {amount}",
    ownMoneyLocked: "แก้หรือลบได้เฉพาะ{name}ที่ถือเงินของทริปอยู่",
    ownMoneyLockedManagers: "แก้หรือลบได้เฉพาะคนถือเงินตอนนี้และคนสร้างทริป",
    ownMoneyLockedHolder: "แก้หรือลบได้เฉพาะคนถือเงินตอนนี้",
    ownMoneyLockedMine: "คุณไม่ได้ถือเงินของทริปแล้ว จึงแก้หรือลบรายจ่ายนี้เองไม่ได้ คนถือเงินตอนนี้แก้ให้ได้",
    history: "ดูประวัติการแก้ไขของรายการนี้",

    decide: {
      title: "อนุมัติสำรองจ่ายนี้",
      help: "เช็กใบเสร็จและคนที่หารก่อน อนุมัติแล้วยอดของ{name}จะเพิ่ม {amount}",
      reject: "ไม่อนุมัติ",
    },

    paybacks: "คืนเงินก่อนเคลียร์",
    /** "แพรคืนให้ · โอน" */
    paybackBy: "{name}คืนให้ · {method}",
    /** The same, while how it was paid back isn't stored (dev, for the designer to check). */
    paybackByName: "{name}คืนให้",
    /**
     * SUC-84, an own-money cost with money taken back from the Pool wallet. `takenLocked` is the designer's
     * (Jira SUC-84 12353); the rest are the designer's (PR #294 comment 7454903838).
     */
    takenLocked: "เอาคืนไปแล้ว {taken} ลบหรือลดต่ำกว่านี้ไม่ได้",
    takeBackBy: "{name}เอาคืนจากกองกลาง",
    ownMoneyTakenPart: "{name}เอาคืนจากกองกลางแล้ว {paid} กองกลางยังติดเงิน {left}",
    ownMoneyTakenAll: "{name}เอาคืนจากกองกลางครบแล้ว ไม่ต้องคืนตอนเคลียร์เงิน",
    payBack: "คืนเงินให้{name}ตอนนี้",
    payBackHelp: "ไม่ต้องรีบคืน ถ้าไม่คืนตอนนี้ จะคืนให้ตอนเคลียร์เงิน",

    manage: {
      title: "จัดการสำรองจ่ายนี้",
      edit: "แก้ไขสำรองจ่าย",
      delete: "ลบสำรองจ่าย",
      deleteSub: "ไม่นับในยอดของใครอีก",
    },
  },

  /**
   * The payer's own Advances: a Trip home section (every Member, the way in to record one) and its
   * full list. Rows that need them come first: rejected, then waiting.
   */
  mine: {
    title: "สำรองจ่ายของฉัน",
    all: "ดูทั้งหมด",
    empty: "จ่ายค่าของทริปด้วยเงินตัวเองไปก่อน บันทึกไว้ที่นี่ แล้วกองกลางจะคืนให้",
    emptyClosed: "ทริปนี้ไม่มีสำรองจ่ายของคุณ",
    add: "บันทึกสำรองจ่าย",
  },

  /** S14 Approvals: the Advances section and its cards. */
  queue: {
    title: "สำรองจ่ายรออนุมัติ ({count})",
    /** "บีม · เครื่องดื่ม". */
    who: "{name} · {category}",
    recorded: "บันทึก {time}",
    noReceipt: "ไม่ได้แนบใบเสร็จ",
    noReceiptHelp: "ขอให้{name}แนบรูปใบเสร็จ หรือยกเว้นใบเสร็จในหน้ารายการนี้",
    /** No photo, but the Trip creator or Money holder waived it: it can be approved. */
    waived: "ยกเว้นใบเสร็จแล้ว",
    /** On the Trip home's "รออนุมัติ" block. */
    homeRow: "สำรองจ่ายของ{name}",
  },

  approve: {
    submit: "อนุมัติ",
    saving: "กำลังอนุมัติ…",
    /** In place of the approve button: no Receipt and no waiver yet. Reject still works. */
    needsReceipt: "อนุมัติได้เมื่อมีรูปใบเสร็จ หรือยกเว้นใบเสร็จแล้ว",
    /** `receipt` / `receipt-required`: the Receipt was removed or the waiver undone meanwhile. */
    receiptRequired: "ยังอนุมัติไม่ได้ รายการนี้ไม่มีรูปใบเสร็จและยังไม่ได้ยกเว้น",
  },

  reject: {
    title: "ไม่อนุมัติสำรองจ่าย",
    picksLabel: "เหตุผลที่ใช้บ่อย",
    /** Short label, then the full sentence it puts in the field. */
    picks: [
      ["ไม่มีใบเสร็จ", "ยังไม่เห็นใบเสร็จ แนบรูปใบเสร็จแล้วส่งให้อนุมัติอีกครั้งได้เลย"],
      ["จำนวนไม่ตรง", "จำนวนเงินไม่ตรงกับใบเสร็จ แก้จำนวนแล้วส่งให้อนุมัติอีกครั้งได้เลย"],
      ["หารผิดคน", "คนที่หารยังไม่ถูก แก้รายชื่อแล้วส่งให้อนุมัติอีกครั้งได้เลย"],
      ["บันทึกซ้ำ", "รายการนี้มีบันทึกไว้แล้ว ลบอันนี้ได้เลย"],
    ],
    label: "เหตุผล (ต้องใส่)",
    placeholder: "บอก{name}ว่าไม่อนุมัติเพราะอะไร ต้องแก้อะไร",
    help: "{name}จะเห็นข้อความนี้ในแอป คนอื่นเห็นแค่ว่าไม่อนุมัติ",
    preview: "{name}จะเห็นแบบนี้",
    cancel: "ยกเลิก",
    submit: "ไม่อนุมัติ ส่งเหตุผล",
    saving: "กำลังส่ง…",
    issues: {
      reason: {
        required: "ใส่เหตุผลก่อน จะได้รู้ว่าต้องแก้อะไร",
        too_long: "เหตุผลยาวไป ใช้ไม่เกิน 200 ตัวอักษร",
      },
      other: "เช็กช่องนี้อีกครั้ง",
    },
  },

  /** The Money holder pays an approved Advance back before the Settlement. */
  payBack: {
    title: "คืนเงินให้{name}",
    owed: "กองกลางติดเงิน{name}",
    amountLabel: "คืน",
    statusHint: "ใส่จำนวนที่โอนหรือให้จริง",
    statusFull: "คืนครบ ไม่ต้องคืนตอนเคลียร์เงิน",
    statusPart: "คืนบางส่วน · ที่เหลือ {left} คืนตอนเคลียร์เงิน",
    statusOver: "เกินที่กองกลางติด {owed} ใส่ไม่เกินนี้",
    methodLabel: "คืนทาง",
    transfer: "โอน",
    cash: "เงินสด",
    dateLabel: "วันที่คืน",
    noteLabel: "หมายเหตุ (ไม่ใส่ก็ได้)",
    footnote: "ทุกคนในทริปเห็นเงินก้อนนี้ในบันทึกกองกลาง เป็นเงินออก",
    submit: "บันทึกการคืน {amount}",
    submitPlain: "บันทึกการคืน",
    saving: "กำลังบันทึก…",
    errorSummary: "แก้ {count} ช่องก่อนบันทึก",
    issues: {
      amount: {
        required: "ใส่จำนวนที่คืน",
        invalid: "ใส่เป็นตัวเลข เช่น 800",
        too_small: "ใส่จำนวนมากกว่า ฿0",
        too_big: "คืนได้ไม่เกินที่กองกลางติดอยู่",
      },
      paidOn: {
        required: "เลือกวันที่คืน",
        invalid: "เลือกวันจากปฏิทิน",
        future: "วันที่คืนต้องเป็นวันนี้หรือก่อนหน้า",
      },
      method: {
        required: "เลือกว่าคืนทางไหน",
      },
      note: {
        too_long: "หมายเหตุยาวไป ใช้ไม่เกิน 200 ตัวอักษร",
      },
      other: "เช็กช่องนี้อีกครั้ง",
    },
  },

  delete: {
    title: "ลบสำรองจ่าย {title}?",
    /** Pending or rejected: nothing counted yet. */
    bodyNotCounted: "ยังไม่ได้นับในยอดของใคร ลบแล้วยังดูได้ในประวัติการแก้ไข",
    /** Approved: {name} is the payer. */
    bodyCounted: "ยอดของ{name}จะลด {amount} และยอดของคนที่หารจะเปลี่ยน ยังดูได้ในประวัติการแก้ไข",
    confirm: "ลบสำรองจ่ายนี้",
    cancel: "ยกเลิก",
    close: "ปิด",
    deleting: "กำลังลบ…",
  },

  /** One-time toasts after a Server Action redirects. Names come from the records, never the query. */
  toast: {
    sent: "ส่งให้อนุมัติแล้ว",
    edited: "บันทึกการแก้ไขแล้ว",
    resent: "ส่งให้อนุมัติอีกครั้งแล้ว",
    deleted: "ลบสำรองจ่ายแล้ว",
    approved: "อนุมัติแล้ว กองกลางติดเงิน{name} {amount}",
    rejected: "ส่งเหตุผลให้{name}แล้ว",
    paidBack: "บันทึกแล้ว คืนเงินให้{name} {amount}",
  },
} as const;
