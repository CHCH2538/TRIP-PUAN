// SUC-87: a receiver's Receiving method as the person who pays them sees it (the Settlement's cards and
// S15; SUC-85 reuses it). The page shows masked values only; the whole number comes from the show / copy
// action alone (ADR 0008 §7). Inside the app only: nothing here goes to a LINE group.
export const receiverDetails = {
  label: {
    promptPay: "พร้อมเพย์",
    bank: "ธนาคาร",
    number: "เลขบัญชี",
    name: "ชื่อบัญชี",
    amount: "จำนวน",
  },
  /** A number on the page: its last 4 digits only. */
  masked: "···· {last4}",
  /** The same, for screen readers. */
  maskedSr: "ลงท้าย {last4}",
  copy: "คัดลอก",
  /** A copy button's name for screen readers. {what}: the line's label. */
  copyWhat: "คัดลอก{what}",
  /** Opens the QR with the exact amount (S15). */
  showQr: "ดู QR พร้อมเพย์ {amount}",
  /** A PromptPay with no copy: QR only. It never says why. */
  noCopy: "เลขพร้อมเพย์นี้คัดลอกไม่ได้ ใช้ QR แทน",
  // After a copy. Never a digit.
  toast: {
    bankNumber: "คัดลอกเลขบัญชีของ{name}แล้ว",
    promptPayNumber: "คัดลอกเลขพร้อมเพย์ของ{name}แล้ว",
    amount: "คัดลอกจำนวนเงินแล้ว",
  },
  /** The receiver has no Receiving method on file. */
  none: {
    title: "{name}ยังไม่ได้ใส่บัญชีรับเงิน",
    body: "ถามเลขบัญชีของ{name}ในแชต หรือจ่ายเป็นเงินสด แล้วกดปุ่มด้านล่าง",
  },
  // The browser refused the clipboard: the number shows once, in a sheet, until it is closed.
  copyFailed: {
    title: "คัดลอกให้ไม่ได้",
    body: "แอปนี้คัดลอกเองไม่ได้ กดค้างที่เลขบัญชีแล้วเลือกคัดลอก",
    hiddenAgain: "ปิดแล้วเลขบัญชีจะซ่อนอีกครั้ง",
    close: "ปิด",
  },
  /** The server did not hand the number out (the transfer changed, or is done). */
  refused: "คัดลอกไม่ได้ รายการโอนอาจเปลี่ยนไปแล้ว ลองใหม่อีกครั้ง",
} as const;
