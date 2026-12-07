// Pay into the Pool wallet with a PromptPay QR (SUC-11). Look: ui-v1 S09.
export const pay = {
  title: "จ่ายเข้ากองกลาง",
  collection: "เก็บเงินรอบที่\u00a0{number}",
  due: "ภายใน {date}",
  early: "ยังไม่ถึงกำหนด จ่ายก่อนได้เลย",
  qrLabel: "QR พร้อมเพย์ {amount} ให้{name}",
  payTo: "พร้อมเพย์ {name} (คนถือเงิน)",
  amountInQr: "จำนวนเงินอยู่ใน QR แล้ว",
  /** Screen readers, in place of the masked ID ("xxx-xxx-4821"), which they read letter by letter. */
  promptPayEnds: "พร้อมเพย์ลงท้าย {digits}",
  longPressSave: "หรือกดค้างที่รูป QR เพื่อบันทึก",
  stepsLabel: "ขั้นตอนการจ่าย",
  stepScan: "สแกน",
  stepTransfer: "โอน",
  stepSlip: "ส่งสลิป",
  sendSlip: "โอนแล้ว ส่งสลิป",
  saveQr: "บันทึก QR",
  saving: "กำลังบันทึก…",
  saved: "บันทึกรูป QR แล้ว เปิดแอปธนาคาร แล้วเลือกสแกนจากรูป",
  saveFailed: "บันทึก QR ไม่สำเร็จ แคปหน้าจอแทนได้เลย",
  /** On a pay card of the Trip home: it shows no QR to screenshot, so this names the link that does. */
  saveFailedOnCard: "บันทึก QR ไม่สำเร็จ กด “ดู QR พร้อมเพย์” แล้วแคปหน้าจอแทน",
  /** On a pay card, when the server refuses the QR: the transfer was received, or the Trip is Closed. */
  saveRefusedOnCard: "บันทึก QR ไม่ได้ รายการโอนอาจเปลี่ยนไปแล้ว",
  // SUC-105: pay part of what is owed first. {owed} and {left} come with their ฿ (formatBaht).
  changeAmount: "เปลี่ยนจำนวน",
  amountLabel: "จ่ายรอบนี้เท่าไร",
  amountHelp: "ต้องจ่ายทั้งหมด {owed} จ่ายบางส่วนก่อนได้",
  makeQr: "ทำ QR ใหม่",
  payFull: "จ่ายเต็ม {owed}",
  partPill: "จ่ายบางส่วน",
  partLine: "จากที่ต้องจ่าย {owed} · จะเหลือ {left}",
  qrPlaceholder: "กด “ทำ QR ใหม่” แล้ว QR จะขึ้นตรงนี้",
  amountErrors: {
    empty: "ใส่จำนวนเงินที่จะจ่าย",
    notNumber: "ใส่เป็นตัวเลข เช่น 500",
    tooSmall: "ใส่จำนวนเงินมากกว่า ฿0",
    over: "จ่ายได้ไม่เกิน {owed} ที่ต้องจ่าย",
    owedChanged: "จำนวนที่ต้องจ่ายเปลี่ยนเป็น {owed} แล้ว ใส่จำนวนอีกครั้ง",
  },
  holderChangingTitle: "กำลังเปลี่ยนคนถือเงิน",
  holderChangingBody: "รอคนถือเงินคนใหม่ตอบรับก่อน แล้วค่อยกลับมาจ่าย ระหว่างนี้ยังไม่มี QR",
};
