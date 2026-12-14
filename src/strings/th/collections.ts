// Collections (SUC-10): New Collection (S07), Collection detail (S08) and recording a payment by hand.
// Words (PM, 5 Dec 2026):
// - A Collection is รอบเก็บเงิน as a noun ("ลบรอบเก็บเงินนี้"); "เก็บเงินรอบที่ 1" is only its default name.
// - ยอด means a Balance only. Collection amounts are ต้องจ่าย, จ่ายแล้ว, จำนวน or เงิน.
// - The Money holder tag is "แพร · คนถือเงิน" in a list row's title, and "แพร (คนถือเงิน)" inside a sentence.
export const collections = {
  defaultName: "เก็บเงินรอบที่ {number}",
  /** One generic line for `{ ok: false, error: "failed" | "forbidden" }`. */
  failed: "บันทึกไม่สำเร็จ ลองอีกครั้ง",
  /** The Trip home toast after a Collection is deleted (`?deleted=<number>`). */
  deleted: "ลบเก็บเงินรอบที่\u00a0{number} แล้ว",
  /** SUC-109: the Trip home toast after a weekly or monthly plan is stopped (`?planStopped=<count>`). */
  planStopped: "หยุดแผนเก็บแล้ว ลบ {count} ครั้งข้างหน้า",
  planStoppedNone: "ไม่มีครั้งไหนลบได้ เพราะมีคนจ่ายล่วงหน้าแล้ว",

  /** S08 created: the message LINE's share screen pre-fills. Never a Balance. */
  share: {
    button: "แชร์ในกลุ่ม",
    /** No amount (SUC-77): the pay link shows each Member their own. */
    text: "{name}\nภายใน {date}\nกดจ่ายได้เลย {url}",
  },

  new: {
    title: "เริ่มเก็บเงิน",
    amountLabel: "จำนวนต่อคน",
    amountHelp: "ทุกคนจ่ายเท่ากัน ปรับรายคนได้ข้างล่าง",
    total: "รวม {amount} จาก {count} คน",
    perMember: "ปรับจำนวนรายคน",
    perMemberChanged: "ปรับแล้ว {count} คน",
    perMemberHelp: "เว้นว่างไว้ถ้าจ่ายเท่าคนอื่น · ใส่ 0 ถ้าคนนี้ไม่ต้องจ่าย",
    /** Screen readers only, before the Member's name: "จำนวนของต้น". */
    memberAmountLabel: "จำนวนของ",
    dueLabel: "ครบกำหนด",
    dueHelp: "บอทจะเตือนคนที่ยังไม่จ่ายก่อนถึงวันนี้",
    nameLabel: "ชื่อรอบ (ไม่ใส่ก็ได้)",
    nameHelp: "ไม่ใส่ จะใช้ชื่อ {name} · ชื่อนี้ขึ้นในกลุ่ม LINE ด้วย อย่าใส่ชื่อคน",
    submit: "เริ่มเก็บเงิน",
    saving: "กำลังบันทึก…",
    errorSummary: "แก้ {count} ช่องก่อนเริ่มเก็บเงิน",
    /** The Shortfall prompt (`?topUp=1`): the amount is prefilled with the Shortfall per Member. */
    topUp: "เก็บเพิ่มเพื่อปิดเงินที่ขาด {amount}",
    /** ADR 0012 / SUC-111: one Collection, or the same amount every week or on the same day every month. */
    repeat: {
      label: "เก็บกี่ครั้ง",
      once: "ครั้งเดียว",
      weekly: "ทุกสัปดาห์",
      monthly: "ทุกเดือน",
    },
    monthly: {
      amountLabel: "จำนวนต่อคนต่อเดือน",
      dueLabel: "ครบกำหนดครั้งแรก",
      dueHelp: "เก็บวันที่เดียวกันทุกเดือน ถ้าเดือนไหนไม่มีวันนั้น ใช้วันสุดท้ายของเดือน · บอทเตือนก่อนครบกำหนดทุกครั้ง",
      untilLabel: "เก็บถึงวันที่ (ไม่ใส่ก็ได้)",
      targetLabel: "เก็บจนครบคนละ (ไม่ใส่ก็ได้)",
      stopHelp: "ใส่อย่างน้อยหนึ่งช่อง ถ้าใส่ทั้งสองช่อง จะหยุดเมื่อถึงอันไหนก่อน",
      /** The live plan under the fields: how many, the last due date, and the last month's amount. */
      plan: "เก็บ {count} ครั้ง ครั้งสุดท้าย {date}",
      planLastSmaller: "เก็บ {count} ครั้ง ครั้งสุดท้าย {date} จ่าย {amount}",
      nameHelp: "ชื่อแต่ละครั้งจะต่อท้ายด้วย 1/{count}, 2/{count}… · ไม่ใส่ จะใช้ชื่อ {name} · ชื่อนี้ขึ้นในกลุ่ม LINE ด้วย อย่าใส่ชื่อคน",
      submit: "เริ่มเก็บทุกเดือน",
      /** The plan's name when none is typed; each month adds " 1/6" and so on. */
      defaultName: "ออมรายเดือน",
      /** SUC-111: the same fields for a weekly plan. Weekly rounds get one reminder, the day before. */
      weeklyAmountLabel: "จำนวนต่อคนต่อสัปดาห์",
      weeklyDueHelp: "เก็บวันเดียวกันทุกสัปดาห์ · บอทเตือน 1 วันก่อนครบกำหนดทุกครั้ง",
      weeklySubmit: "เริ่มเก็บทุกสัปดาห์",
      weeklyDefaultName: "ออมรายสัปดาห์",
    },
    issues: {
      amount: {
        required: "ใส่จำนวนเงินต่อคน",
        invalid: "ใส่เป็นตัวเลข เช่น 1,500",
        too_small: "ใส่จำนวนเงินมากกว่า ฿0",
      },
      dueDate: {
        required: "เลือกวันครบกำหนด",
        invalid: "เลือกวันจากปฏิทิน",
        past: "วันครบกำหนดต้องเป็นวันนี้หรือหลังจากนี้",
      },
      memberAmount: {
        invalid: "ใส่เป็นตัวเลข หรือ 0 ถ้าไม่ต้องจ่าย",
      },
      name: {
        too_long: "ชื่อยาวไป ตัดให้สั้นลง",
      },
      untilDate: {
        invalid: "เลือกวันจากปฏิทิน",
        before_first: "วันสุดท้ายต้องไม่ก่อนวันครบกำหนดครั้งแรก",
      },
      target: {
        invalid: "ใส่เป็นตัวเลข เช่น 6,000",
        too_small: "ใส่จำนวนเงินมากกว่า ฿0",
      },
      stop: {
        required: "ใส่วันที่เก็บถึง หรือจำนวนที่ต้องเก็บให้ครบ",
        too_many: "เก็บได้ไม่เกิน 24 ครั้ง ลดวันที่ หรือเพิ่มจำนวนต่อครั้ง",
        too_big: "บันทึกทีเดียวไม่ไหว ลดจำนวนครั้ง หรือจำนวนคนที่ปรับรายคน",
        too_many_plans: "ทริปนี้มีแผนเก็บซ้ำอยู่ 3 แผนแล้ว หยุดแผนเดิมก่อน แล้วค่อยสร้างใหม่",
      },
      other: "เช็กช่องนี้อีกครั้ง",
    },
  },

  detail: {
    perMember: "{amount} ต่อคน",
    /** In place of the Pay button on a Closed or archived Trip: no QR, as a payment there can't be recorded. */
    tripEndedNoPay: "ทริปนี้ปิดหรือเก็บไว้แล้ว เลยจ่ายผ่านแอปไม่ได้",
    due: "ภายใน {date}",
    collected: "เข้ากองกลางแล้ว จาก {total} · {paid} จาก {count} คน",
    /** The progress bar's name: it measures money, so it says money (the people count is in `collected`). */
    progress: "เข้ากองกลางแล้ว {amount} จาก {total}",
    overdueTitle: "เลยกำหนดแล้ว {days} วัน",
    /** Due today or the server sent no day count. */
    overdueTitleToday: "เลยกำหนดแล้ว",
    overdueBody: "ครบกำหนด {date} · ยังไม่จ่าย {count} คน",
    createdTitle: "เริ่มเก็บเงินรอบที่\u00a0{number} แล้ว",
    createdBody: "แชร์ในกลุ่ม LINE ให้ทุกคนเห็นว่าต้องจ่ายเท่าไร แล้วกดจ่ายได้เลย ข้อความจะส่งในชื่อคุณ",
    sections: {
      unpaid: "ยังไม่จ่าย ({count})",
      partial: "จ่ายบางส่วน ({count})",
      waiting: "รอตรวจสลิป ({count})",
      paid: "จ่ายแล้ว ({count})",
      exempt: "ไม่ต้องจ่ายรอบนี้ ({count})",
    },
    sub: {
      unpaid: "ยังไม่ส่งสลิป",
      unpaidOwes: "ต้องจ่าย {amount}",
      overdue: "เลยกำหนดแล้ว",
      overdueOwes: "ต้องจ่าย {amount} · เลยกำหนดแล้ว",
      waiting: "ส่งสลิปแล้ว รอคนถือเงินตรวจ",
      received: "ได้รับ {amount}",
      slip: "ยืนยันสลิปแล้ว {date}",
      manual: "{name}บันทึกเอง {date}",
      /** SUC-106: Paid more. On a paid row it follows how it was paid; on a row lowered to ฿0 it stands alone. */
      over: "จ่ายเกิน {amount} · นับคืนตอนเคลียร์เงิน",
    },
    method: {
      transfer: "โอน",
      cash: "เงินสด",
    },
    pill: {
      owes: "ต้องจ่าย {amount}",
      left: "เหลือ {amount}",
      waiting: "รอตรวจสลิป",
      paid: "จ่ายแล้ว",
    },
    viewer: "{name} (ฉัน)",
    moneyHolder: "{name} · คนถือเงิน",
    record: "บันทึกเอง",
    recordFor: "บันทึกเองว่า{name}จ่าย",
    /** The viewer's own pay button (S08 → S09). */
    pay: "จ่าย {amount}",
    /** The viewer's own Slip waits for the Money holder (S08 → S10). */
    viewSlip: "ดูสลิปที่ส่ง",
    holderPendingTitle: "รอคนถือเงินคนใหม่ตอบรับก่อน",
    holderPendingBody: "ระหว่างนี้ยังบันทึกการจ่ายไม่ได้",
    /** SUC-56 M5: the Settlement has started, so no payment is recorded by hand (the record buttons are gone). */
    settlingTitle: "ตอนนี้กำลังเคลียร์เงินอยู่ บันทึกการจ่ายเพิ่มไม่ได้แล้ว",
    settlingBody: "ให้โอนตามรายการในหน้าเคลียร์เงินแทน",
    /** S08 manage: the Trip creator or Money holder, at the end of the screen. */
    manage: {
      title: "จัดการรอบเก็บเงินนี้",
      edit: "แก้ไขชื่อและวันครบกำหนด",
      /** SUC-106: the Trip creator only, before the Settlement. */
      lower: "ลดจำนวนเงิน",
      lowerSub: "ลดให้ทุกคนหรือรายคน · เพิ่มไม่ได้",
      delete: "ลบรอบเก็บเงินนี้",
      deleteOk: "ลบได้ เพราะยังไม่มีใครจ่าย",
      deleteBlocked: "ลบไม่ได้ เพราะมีคนจ่ายหรือส่งสลิปแล้ว",
      /** SUC-109: the Trip creator only, on a round of a weekly or monthly plan that still has rounds to come. */
      stopPlan: "หยุดแผนเก็บนี้",
      stopPlanSub: "ลบ {count} ครั้งข้างหน้าที่ยังไม่มีใครจ่าย",
    },
  },

  /** S08 edit sheet: name and due date only. Amounts are fixed once the Collection has started. */
  edit: {
    title: "แก้ไขเก็บเงินรอบที่\u00a0{number}",
    nameLabel: "ชื่อรอบ (ไม่ใส่ก็ได้)",
    nameHelp: "ไม่ใส่ จะใช้ชื่อ {name} · ชื่อนี้ขึ้นในกลุ่ม LINE ด้วย อย่าใส่ชื่อคน",
    dueLabel: "ครบกำหนด",
    dueHelp: "บอทจะเตือนคนที่ยังไม่จ่ายก่อนถึงวันนี้",
    /** SUC-106: why the amounts are not here, by who looks. The Settlement started wins over the others. */
    amountsFixed: {
      creator: "ลดจำนวนเงินได้ที่ “ลดจำนวนเงิน” ในหน้ารอบนี้",
      holder: "จำนวนเงินลดได้เฉพาะคนสร้างทริป",
      settling: "จำนวนเงินแก้ไม่ได้ เพราะเริ่มเคลียร์เงินแล้ว",
    },
    history: "การแก้ไขจะอยู่ในประวัติการแก้ไขที่ทุกคนเห็น",
    submit: "บันทึกการแก้ไข",
    saving: "กำลังบันทึก…",
    errorSummary: "แก้ {count} ช่องก่อนบันทึก",
    issues: {
      name: {
        too_long: "ชื่อยาวไป ตัดให้สั้นลง",
      },
      dueDate: {
        required: "เลือกวันครบกำหนด",
        invalid: "เลือกวันจากปฏิทิน",
        past: "วันครบกำหนดต้องเป็นวันนี้หรือหลังจากนี้",
      },
      other: "เช็กช่องนี้อีกครั้ง",
    },
  },

  /** SUC-106 (ADR 0011): the Trip creator lowers what is asked, for everyone or one Member. Never raises it. */
  lower: {
    title: "ลดจำนวนเงิน",
    /** The first line: which Collection, and what it asks each person now (left out when amounts differ per person). */
    context: "{collection} · ตอนนี้ {old} ต่อคน",
    contextPlain: "{collection}",
    scopeLabel: "ลดให้ใคร",
    scopeAll: "ทุกคน",
    scopeOne: "คนเดียว",
    allLabel: "จำนวนใหม่ต่อคน",
    allHelp: "ตอนนี้ {old} · ใส่น้อยกว่านี้",
    /** Counts only, never names. */
    summary: {
      total: "รวมที่ต้องเก็บ {old} → {new}",
      extra: "{count} คนจ่ายแล้ว จะจ่ายเกินคนละ {extra} · นับคืนตอนเคลียร์เงิน",
      extraVaries: "{count} คนจ่ายแล้ว จะจ่ายเกิน · นับคืนตอนเคลียร์เงิน",
      kept: "{count} คนที่ตั้งไว้ต่ำกว่านี้ ไม่เปลี่ยน",
      member: "{name}จ่ายแล้ว {paid} จะจ่ายเกิน {extra} · นับคืนตอนเคลียร์เงิน",
    },
    pickLabel: "เลือกคน",
    memberOwes: "ต้องจ่าย {amount}",
    memberPaid: "จ่ายแล้ว {amount}",
    memberPaidLeft: "จ่ายแล้ว {paid} · เหลือ {left}",
    memberLabel: "จำนวนใหม่ของ{name}",
    memberHelp: "ตอนนี้ต้องจ่าย {owed} · ใส่ 0 ถ้าไม่ต้องจ่ายรอบนี้",
    submit: "ลดจำนวนเงิน",
    saving: "กำลังบันทึก…",
    noRaise: "ลดแล้วเพิ่มกลับไม่ได้ ถ้าต้องเก็บเพิ่ม ให้เริ่มรอบเก็บเงินใหม่",
    history: "การลดจะอยู่ในประวัติการแก้ไขที่ทุกคนเห็น ไม่มีข้อความในกลุ่ม LINE",
    errorSummary: "แก้ {count} ช่องก่อนบันทึก",
    errors: {
      empty: "ใส่จำนวนใหม่",
      notNumber: "ใส่เป็นตัวเลข เช่น 3,000",
      tooSmallAll: "ใส่จำนวนเงินมากกว่า ฿0",
      tooSmallOne: "ใส่ 0 ขึ้นไป",
      notLower: "ใส่น้อยกว่า {old} (ลดได้อย่างเดียว)",
      noMember: "เลือกคนที่จะลด",
      amountChanged: "จำนวนเงินรอบนี้เพิ่งเปลี่ยน ดูจำนวนใหม่แล้วลองอีกครั้ง",
      settlementStarted: "ตอนนี้กำลังเคลียร์เงินอยู่ ลดจำนวนเงินไม่ได้แล้ว",
    },
    /** The S08 toast after saving (`?lowered=`). */
    done: {
      all: "ลดเป็น {new} ต่อคนแล้ว",
      one: "ลดจำนวนของ{name}เป็น {new} แล้ว",
      zero: "{name}ไม่ต้องจ่ายรอบนี้แล้ว",
    },
  },

  /** S08 delete: the confirm step. Only while nobody has paid or sent a Slip. */
  delete: {
    title: "ลบเก็บเงินรอบที่\u00a0{number}?",
    body: "ยังไม่มีใครจ่ายรอบนี้ ลบแล้วรอบนี้จะหายจากทริป แต่ยังอยู่ในประวัติการแก้ไข",
    confirm: "ลบรอบเก็บเงินนี้",
    cancel: "ยกเลิก",
    close: "ปิด",
    deleting: "กำลังลบ…",
    /** Someone paid or sent a Slip after the sheet opened. */
    forbidden: "ลบไม่ได้แล้ว เพราะมีคนจ่ายหรือส่งสลิปแล้ว",
  },

  /** SUC-109 (ADR 0012): stop a monthly plan. The Trip creator only. */
  stopPlan: {
    title: "หยุดแผนเก็บนี้?",
    body: "ครั้งข้างหน้าที่ยังไม่มีใครจ่ายหรือส่งสลิปจะถูกลบ ({count} ครั้ง) ครั้งที่ถึงกำหนดแล้วหรือมีคนจ่ายแล้วยังอยู่เหมือนเดิม และทุกอย่างยังอยู่ในประวัติการแก้ไข",
    confirm: "หยุดแผนเก็บ",
    cancel: "ยกเลิก",
    stopping: "กำลังหยุด…",
  },

  record: {
    title: "บันทึกการจ่ายเอง",
    owes: "ต้องจ่าย",
    amountLabel: "ได้รับ",
    statusPaid: "ครบตามที่ต้องจ่าย {name}จะเป็นจ่ายแล้ว",
    statusOver: "ครบตามที่ต้องจ่าย {name}จะเป็นจ่ายแล้ว · เกินมา {amount} นับเข้ายอดของ{name}",
    statusPartial: "น้อยกว่า {owed} จะเป็นจ่ายบางส่วน · {name}จะเหลือ {left}",
    statusHint: "ใส่จำนวนเงินที่ได้รับ เช่น 5,000",
    methodLabel: "จ่ายยังไง",
    transfer: "โอนเข้าบัญชี",
    transferTo: "โอนเข้าบัญชี{name}",
    cash: "เงินสด",
    dateLabel: "วันที่ได้รับ",
    noteLabel: "หมายเหตุ (ไม่ใส่ก็ได้)",
    footnote: "ทุกคนในทริปเห็นว่าคุณเป็นคนบันทึก รายการนี้จะขึ้นในบันทึกกองกลางเป็นเงินเข้า",
    submit: "บันทึกว่า{name}จ่าย {amount}",
    submitPlain: "บันทึกการจ่าย",
    saving: "กำลังบันทึก…",
    errorSummary: "แก้ {count} ช่องก่อนบันทึก",
    done: "บันทึกแล้ว {name}จ่าย {amount}",
    doneLeft: "บันทึกแล้ว {name}จ่าย {amount} เหลือ {left}",
    issues: {
      amount: {
        required: "ใส่จำนวนเงินที่ได้รับ",
        invalid: "ใส่เป็นตัวเลข เช่น 5,000",
        too_small: "ใส่จำนวนเงินมากกว่า ฿0",
        settling: "ตอนนี้กำลังเคลียร์เงินอยู่ บันทึกการจ่ายเพิ่มไม่ได้แล้ว ให้โอนตามรายการในหน้าเคลียร์เงินแทน",
      },
      receivedDate: {
        invalid: "เลือกวันจากปฏิทิน",
        future: "วันที่ได้รับต้องเป็นวันนี้หรือก่อนหน้า",
      },
      method: {
        required: "เลือกว่าจ่ายยังไง",
      },
      note: {
        too_big: "หมายเหตุยาวไป ใช้ไม่เกิน 200 ตัวอักษร",
      },
      other: "เช็กช่องนี้อีกครั้ง",
    },
  },
};
