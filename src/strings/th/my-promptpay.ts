// A Member's own PromptPay for the Settlement (SUC-38): typed, or read from their own bank QR, the same
// way as the Money holder's (SUC-48). One per person, used in every Trip. Only Members who owe them see
// it, and only while a Trip is Settling, as a QR with the exact amount and the last 4 digits. The
// picture is never kept. Only the Member themselves adds, changes or removes it.
export const myPromptPay = {
  title: "พร้อมเพย์รับเงินของฉัน",
  lead: "ใส่ไว้ ตอนเคลียร์เงินคนที่ต้องโอนให้คุณจะสแกน QR จ่ายได้เลย ไม่ต้องถามเลขบัญชีในแชต",

  /** Always on the screen, before anything is typed: who sees it, when. */
  who: {
    title: "ใครเห็นบ้าง",
    points: [
      "เฉพาะคนที่ต้องโอนให้คุณ และเฉพาะตอนเคลียร์เงิน",
      "ในแอปเห็นแค่ 4 ตัวท้าย คนอื่นในทริปไม่เห็น",
      "ใช้กับทุกทริปของคุณ เปลี่ยนหรือลบได้ทุกเมื่อ",
    ],
  },

  label: "เบอร์มือถือหรือเลขบัตรประชาชนที่ผูกพร้อมเพย์",
  help: "เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก",
  /** The QR had an amount in it: the Settlement sets each amount. */
  hadAmount: "QR นี้มีจำนวนเงินอยู่ด้วย ใช้แค่เลขบัญชี จำนวนเงินจะเป็นยอดที่แต่ละคนต้องโอนให้คุณ",
  save: "บันทึกพร้อมเพย์",
  saving: "กำลังบันทึก…",

  /** The account set now. */
  current: "ตอนนี้รับเงินเข้า",
  change: "เปลี่ยน",
  remove: "ลบพร้อมเพย์",
  newLabel: "บัญชีใหม่",
  cancel: "ยกเลิก",

  changeSheet: {
    title: "เปลี่ยนเป็นบัญชีนี้?",
    from: "จาก {masked}",
    to: "เป็น {masked}",
    points: ["คนที่ยังไม่ได้โอนให้คุณจะเห็น QR ของบัญชีใหม่ทันที", "เงินที่คุณกดรับแล้วไม่เปลี่ยน"],
    confirm: "เปลี่ยนบัญชี",
    pending: "กำลังเปลี่ยน…",
  },

  /** Not a delete of money: the normal button style, and it can be added again. */
  removeSheet: {
    title: "ลบพร้อมเพย์รับเงิน?",
    points: ["คนที่ต้องโอนให้คุณจะไม่เห็น QR ต้องโอนให้คุณเอง", "ใส่ใหม่ได้ทุกเมื่อ"],
    confirm: "ลบพร้อมเพย์",
    pending: "กำลังลบ…",
  },

  /** The way in: on Members (S16), the Settlement and the website Account (S18). */
  row: {
    title: "พร้อมเพย์รับเงินของฉัน",
    set: "{kind} {masked}",
    none: "ยังไม่ได้ใส่ · ใส่ไว้ คนที่โอนให้คุณจะสแกนจ่ายได้",
  },

  toast: {
    saved: "บันทึกพร้อมเพย์รับเงินแล้ว",
    changed: "เปลี่ยนพร้อมเพย์รับเงินแล้ว",
    removed: "ลบพร้อมเพย์รับเงินแล้ว",
    /** SUC-87: a replace that waits (someone still has to pay them). {hours} comes from PERSONAL_ACCOUNT_DELAY_MS. */
    waiting: "บัญชีใหม่จะเริ่มใช้ใน {hours} ชั่วโมง",
  },

  invalid: "ใช้เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก ที่ผูกพร้อมเพย์",
  same: "เป็นบัญชีเดิม ใส่บัญชีใหม่ที่จะใช้แทน",
  failed: "บันทึกไม่สำเร็จ ลองอีกครั้ง",
} as const;
