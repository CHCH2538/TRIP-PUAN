// The Money holder's PromptPay, typed or read from their own bank QR, and changed at any time
// (SUC-48). The app reads only the account out of the picture and keeps drawing its own QR with each
// Member's exact amount: the picture is never kept and never shown to payers. Masked IDs only.
export const receivingAccount = {
  /** Kind of PromptPay ID, before the masked value. */
  kind: { phone: "เบอร์มือถือ", "national-id": "เลขบัตรประชาชน", ewallet: "เลข e-Wallet" },
  /**
   * SUC-53: the server can't save a PromptPay right now (no key in Production). Shown on every screen
   * that saves one: making a Trip, accepting Money holder, changing the account, My PromptPay.
   */
  unavailable: "บันทึกพร้อมเพย์ไม่ได้ตอนนี้ ลองใหม่ภายหลัง",
  upload: {
    or: "หรือ",
    button: "อัปโหลด QR ของฉัน",
    help: "ใช้รูป QR รับเงินพร้อมเพย์จากแอปธนาคารของคุณ",
    reading: "กำลังอ่าน QR…",
    /** Every refused message ends with the other way, so nobody is stuck. */
    typeInstead: "หรือพิมพ์เบอร์มือถือแทน",
  },
  refused: {
    "no-qr": { title: "ไม่เจอ QR ในรูปนี้", body: "ลองรูปที่เห็น QR ชัดทั้งอัน" },
    "not-payment": { title: "QR นี้ไม่ใช่ QR รับเงิน", body: "ใช้ QR รับเงินพร้อมเพย์จากแอปธนาคารของคุณ" },
    "not-promptpay": {
      title: "QR นี้ไม่ใช่พร้อมเพย์ของคุณ",
      body: "QR ร้านค้า จ่ายบิล หรือ QR ต่างประเทศใช้ไม่ได้ ใช้ QR รับเงินพร้อมเพย์ของคุณเอง",
    },
    damaged: { title: "อ่าน QR นี้ไม่ได้", body: "รูปอาจไม่ชัดหรือ QR เสีย ลองแคปหน้าจอใหม่" },
  },
  confirm: {
    title: "ใช้บัญชีนี้รับเงิน?",
    to: "โอนเข้า พร้อมเพย์ {masked}",
    /** Screen readers: the masked value reads letter by letter. */
    toSr: "โอนเข้า พร้อมเพย์ {kind} ลงท้าย {digits}",
    privacy: "อ่านแค่เลขบัญชีจากรูป ไม่เก็บรูป และไม่มีใครเห็นรูปนี้",
    hadAmount: "QR นี้มีจำนวนเงินอยู่ด้วย ใช้แค่เลขบัญชี จำนวนเงินจะเป็นของแต่ละรอบเหมือนเดิม",
    use: "ใช้บัญชีนี้",
    another: "เลือกรูปอื่น",
  },
  /** Set from an upload and confirmed, in the field's place. */
  fromQr: "จาก QR ของคุณ",
  clear: "เปลี่ยน",
  /**
   * SUC-86 (designer 12326, 12329): the Trip account's row, on Members for the Money holder and on Trip
   * settings. `{account}`: the method and the masked account. The second half says who pays into it, so
   * nobody takes it for their Personal account: it may wrap, and is never cut.
   */
  row: {
    title: "บัญชีทริป",
    sub: "{account} · สมาชิกโอนเงินกองกลางเข้าบัญชีนี้",
  },
  change: {
    title: "เปลี่ยนบัญชีทริป",
    /** The same screen while the Trip has no Trip account yet: a first set, not a change. */
    setTitle: "บัญชีทริป",
    /** Under either title. */
    screenLine: "ทริป {tripName} · เงินกองกลางโอนเข้าบัญชีนี้",
    /** The save button of a first set. */
    save: "บันทึกบัญชีทริป",
    current: "ตอนนี้รับเงินเข้า",
    lead: "บัญชีใหม่",
    help: "เปลี่ยนได้ทุกเมื่อ QR จ่ายเงินทุกอันจะโอนเข้าบัญชีใหม่",
    submit: "เปลี่ยนบัญชี",
    same: "เป็นบัญชีเดิม ใส่บัญชีใหม่ที่จะใช้แทน",
    sheetTitle: "เปลี่ยนบัญชีทริปเป็นบัญชีนี้?",
    from: "จาก {masked}",
    to: "เป็น {masked}",
    points: [
      "QR จ่ายเงินทุกอันจะโอนเข้าบัญชีใหม่ทันที",
      "สมาชิกจะเห็นแจ้งในหน้าจ่ายเงิน 7 วันว่าคุณเปลี่ยนบัญชี",
      "เงินที่ยืนยันแล้วไม่เปลี่ยน",
    ],
    /** SUC-62: the sheet when the new account waits 12 hours (something was paid). */
    waitPoints: ["ทุกคนยังโอนเข้าบัญชีเดิมได้อีก 12 ชั่วโมง แล้วบัญชีใหม่จึงเริ่มใช้", "เงินที่ยืนยันแล้วอยู่ครบ ไม่ต้องโอนใหม่"],
    /** SUC-62 (designer 12208 §4e): above the save button while a change waits. */
    pendingLine: "มีการเปลี่ยนรออยู่ ถ้าบันทึกบัญชีใหม่ จะแทนที่อันเดิมและเริ่มนับ 12 ชั่วโมงใหม่",
    confirm: "เปลี่ยนบัญชี",
    pending: "กำลังเปลี่ยน…",
    cancel: "ยกเลิก",
    forbidden: "เฉพาะคนถือเงินเปลี่ยนบัญชีทริปได้",
    failed: "เปลี่ยนไม่สำเร็จ ลองอีกครั้ง",
    invalid: "ใช้เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก ที่ผูกพร้อมเพย์",
    /** SUC-62 (designer 12208 §4f): changed with no wait (nothing paid yet). */
    toast: "เปลี่ยนบัญชีทริปแล้ว",
    /** SUC-86 (designer 12322 point 3): the first Trip account of a Trip created with none. In use at once, never a wait. */
    toastSet: "บันทึกบัญชีทริปแล้ว",
    /** SUC-62 (designer 12208 §4f): saved, and it waits. `{when}`: the day and Bangkok time. */
    toastWaiting: "บันทึกแล้ว บัญชีใหม่เริ่มใช้ {when} แจ้งสมาชิกทุกคนแล้ว",
  },
  /**
   * SUC-62 (designer 12208 §4): a new account waiting its 12 hours. Info tone, on the change screen, Trip
   * home, the Collection screens and Trip settings. `{when}`, `{requestedAt}`: the day and Bangkok time.
   */
  pending: {
    /** §4a: the Money holder and the Trip creator, who can cancel. */
    title: "กำลังจะเปลี่ยนบัญชีรับเงิน",
    body: "บัญชีใหม่ลงท้าย {last4} จะเริ่มใช้ {when} ระหว่างนี้ทุกคนยังโอนเข้าบัญชีเดิมลงท้าย {oldLast4}",
    by: "{name}ขอเปลี่ยนเมื่อ {requestedAt}",
    why: "รอ 12 ชั่วโมงเพื่อให้ทุกคนเห็นก่อน ถ้าไม่ได้ขอเปลี่ยน กดยกเลิกได้เลย",
    cancel: "ยกเลิกการเปลี่ยน",
    /** §4b: every other Member. */
    member: {
      title: "บัญชีรับเงินกำลังจะเปลี่ยน",
      body: "ตอนนี้ยังไม่มีอะไรเปลี่ยน โอนเข้าบัญชีเดิมลงท้าย {oldLast4} ได้ตามปกติ บัญชีใหม่ลงท้าย {last4} เริ่มใช้ {when}",
      ask: "ถ้าดูไม่ถูก บอก{holder}หรือ{creator}ให้กดยกเลิก",
      /** The Money holder is also the Trip creator: one name. */
      askOne: "ถ้าดูไม่ถูก บอก{name}ให้กดยกเลิก",
    },
    /** §4c: one line above the pay QR, which stays the old account's. */
    payLine: "โอนเข้าบัญชีนี้ได้ตามปกติ จะเปลี่ยนเป็นบัญชีลงท้าย {last4} {when}",
    /** §4d: Trip settings' receiving-account row. */
    settingsSub: "ลงท้าย {oldLast4} · กำลังเปลี่ยนเป็น {last4} เริ่ม {when}",
    /** The cancel confirm sheet, and the toast after. */
    sheet: {
      title: "ยกเลิกการเปลี่ยนบัญชี?",
      body: "บัญชีเดิมลงท้าย {oldLast4} ใช้ต่อ สมาชิกทุกคนจะเห็นว่ายกเลิกแล้ว",
      confirm: "ยกเลิกการเปลี่ยน",
      keep: "ไม่ยกเลิก",
      busy: "กำลังยกเลิก…",
    },
    cancelled: "ยกเลิกแล้ว บัญชีเดิมใช้ต่อ",
    /** Not cancelled for a plain reason (network, busy): trying again can work. */
    cancelFailed: "ยกเลิกไม่สำเร็จ ลองอีกครั้ง",
    /** Nothing left to cancel: the change started already, or someone else cancelled it. */
    cancelGone: "ยกเลิกไม่ได้ การเปลี่ยนนี้อาจเริ่มใช้แล้ว หรือมีคนยกเลิกไปแล้ว",
  },
  /** SUC-62 §4g: every Member, for 24 hours after a change that took effect. */
  changedBanner: "{name}เปลี่ยนบัญชีรับเงินเป็นบัญชีลงท้าย {last4} เมื่อ {when}",
  /** The 7-day notice on the pay screen (S09) and the Collection screen. */
  notice: {
    title: "{name}เปลี่ยนบัญชีรับเงินเมื่อ {date}",
    body: "QR ในหน้านี้เป็นบัญชีใหม่แล้ว ถ้าเคยบันทึก QR เก่าไว้ ใช้อันนี้แทน",
    /** The bank pay sheet has no QR. */
    bodyBank: "บัญชีในหน้านี้เป็นบัญชีใหม่แล้ว ถ้าเคยจดหรือคัดลอกเลขบัญชีเก่าไว้ ใช้อันนี้แทน",
  },
} as const;
