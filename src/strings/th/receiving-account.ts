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
  row: {
    title: "พร้อมเพย์รับเงิน",
    sub: "{kind} {masked}",
  },
  change: {
    title: "เปลี่ยนพร้อมเพย์รับเงิน",
    current: "ตอนนี้รับเงินเข้า",
    lead: "บัญชีใหม่",
    help: "เปลี่ยนได้ทุกเมื่อ QR จ่ายเงินทุกอันจะโอนเข้าบัญชีใหม่",
    submit: "เปลี่ยนบัญชี",
    same: "เป็นบัญชีเดิม ใส่บัญชีใหม่ที่จะใช้แทน",
    sheetTitle: "เปลี่ยนเป็นบัญชีนี้?",
    from: "จาก {masked}",
    to: "เป็น {masked}",
    points: [
      "QR จ่ายเงินทุกอันจะโอนเข้าบัญชีใหม่ทันที",
      "สมาชิกจะเห็นแจ้งในหน้าจ่ายเงิน 7 วันว่าคุณเปลี่ยนบัญชี",
      "เงินที่ยืนยันแล้วไม่เปลี่ยน",
    ],
    /** SUC-62: the sheet when the new account waits 12 hours (something was paid). Draft: designer to review. */
    waitPoints: ["ทุกคนยังโอนเข้าบัญชีเดิมต่ออีก 12 ชั่วโมง แล้วบัญชีใหม่จะเริ่มใช้", "เงินที่ยืนยันแล้วไม่เปลี่ยน"],
    /** SUC-62 (designer 12208 §4e): above the save button while a change waits. */
    pendingLine: "มีการเปลี่ยนรออยู่ ถ้าบันทึกบัญชีใหม่ จะแทนที่อันเดิมและเริ่มนับ 12 ชั่วโมงใหม่",
    confirm: "เปลี่ยนบัญชี",
    pending: "กำลังเปลี่ยน…",
    cancel: "ยกเลิก",
    forbidden: "เฉพาะคนถือเงินเปลี่ยนบัญชีรับเงินได้",
    failed: "เปลี่ยนไม่สำเร็จ ลองอีกครั้ง",
    invalid: "ใช้เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก ที่ผูกพร้อมเพย์",
    toast: "เปลี่ยนพร้อมเพย์รับเงินแล้ว",
    /** SUC-62 (designer 12208 §4f): saved, and it waits. `{when}`: the day and Bangkok time. */
    toastWaiting: "บันทึกแล้ว บัญชีใหม่เริ่มใช้ {when}",
  },
  /** The 7-day notice on the pay screen (S09) and the Collection screen. */
  notice: {
    title: "{name}เปลี่ยนบัญชีรับเงินเมื่อ {date}",
    body: "QR ในหน้านี้เป็นบัญชีใหม่แล้ว ถ้าเคยบันทึก QR เก่าไว้ ใช้อันนี้แทน",
  },
} as const;
