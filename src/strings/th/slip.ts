// Send a Slip for a Collection, and see what happened to it (SUC-12). Look: ui-v1 S09 upload and S10.
export const slip = {
  collection: "เก็บเงินรอบที่\u00a0{number}",
  holder: "{name} (คนถือเงิน)",

  // pick (S09 upload, as a screen)
  pickTitle: "ส่งสลิปที่โอนแล้ว",
  payTo: "โอนให้{name} (คนถือเงิน)",
  fromGallery: "เลือกรูปจากคลังรูปภาพ",
  fromCamera: "ถ่ายรูปสลิป",
  pickHelp: "ใช้รูปสลิปตัวเต็ม ให้เห็น QR ชัดๆ",
  privacy: "รูปสลิปเห็นได้แค่คุณ คนถือเงิน และคนสร้างทริป",
  notPaidYet: "ยังไม่ได้โอน ดู QR",
  lastRejected: "ครั้งก่อนสลิปไม่ผ่าน · เหตุผลจาก{name}",

  // sending (S10 uploading + checking)
  sendingTitle: "กำลังส่งสลิป",
  sendingBody: "อ่าน QR ในสลิปและเช็กว่าไม่เคยใช้มาก่อน ใช้เวลาไม่กี่วินาที",
  pickedAlt: "สลิปที่เลือก",

  // waiting (S10 sent)
  waitingTitle: "ส่งสลิปให้{name}แล้ว",
  waitingBody: "{name}จะเช็กเงินที่เข้าในแอปธนาคารแล้วกดยืนยัน ดูผลได้ในหน้าทริป หรือพิมพ์ “สถานะ” ในแชท ไม่ต้องจ่ายซ้ำ",
  waitingPill: "รอตรวจสลิป",
  unchecked: "อ่าน QR ในสลิปไม่ได้ {name}จะเห็นว่าสลิปนี้ยังเช็กไม่ได้ว่าเคยใช้หรือยัง",
  sentAlt: "สลิปที่ส่ง {collection}",

  // confirmed (S10 verified)
  confirmedTitle: "{name}ยืนยันแล้ว",
  confirmedBody: "เข้ากองกลาง {time}", // after the amount
  stamp: "จ่ายแล้ว",
  statusPaid: "จ่ายแล้ว",
  statusPartial: "จ่ายบางส่วน · เหลือ {amount}",
  payRest: "จ่ายส่วนที่เหลือ",

  // rejected (S10 rejected)
  rejectedTitle: "สลิปไม่ผ่าน",
  rejectedBody: "{name}ตรวจแล้ว ยังไม่นับว่าจ่ายรอบนี้",
  /** When no name is known for who rejected it: never the current Money holder's name. */
  rejectedBodyNoName: "สลิปนี้ไม่ผ่านการตรวจ ยังไม่นับว่าจ่ายรอบนี้",
  reasonNoName: "เหตุผล",
  rejectedAt: "ตรวจเมื่อ {time}",
  /** The reason's heading when whoever rejected it is no longer the Money holder. */
  reasonFromEarlier: "เหตุผลจาก{name}",
  // The same transfer can't be sent twice, so a real one rejected by mistake goes through the Money holder.
  rejectedHelp: "ถ้าโอนไปแล้วจริง ให้{name}เช็กแอปธนาคาร แล้วบันทึกจำนวนที่ได้รับให้เองในแอป ไม่ต้องส่งสลิปเดิมซ้ำ",
  sendNew: "ส่งสลิปใหม่",

  // unreadable (S10 unreadable)
  unreadableTitle: "อ่าน QR ในสลิปไม่ได้",
  unreadableBody: "รูปอาจเบลอ หรือ QR ถูกตัด ลองเลือกรูปสลิปตัวเต็มอีกครั้ง ถ้ายังไม่ได้ ส่งให้{name}ดูเองได้",
  pickAgain: "เลือกรูปใหม่",
  sendAnyway: "ส่งให้{name}ดูเอง",

  // used (S10 used)
  usedTitle: "สลิปนี้ใช้ไปแล้ว",
  usedHere: "สลิปนี้เคยส่งเข้าทริปนี้เมื่อ {date} ใช้ซ้ำไม่ได้",
  usedElsewhere: "สลิปนี้เคยใช้จ่ายไปแล้ว ใช้ซ้ำไม่ได้",
  pickOther: "เลือกสลิปอื่น",

  // details list
  kvCollection: "รอบเก็บเงิน",
  kvTo: "โอนเข้า",
  kvStatus: "สถานะ",
  kvSent: "ส่งเมื่อ",
  kvSlip: "สลิป",

  backToTrip: "กลับหน้าทริป",
  retry: "ลองอีกครั้ง",
  failed: "ส่งสลิปไม่สำเร็จ",
  failedBody: "เช็กอินเทอร์เน็ตแล้วลองอีกครั้ง ไม่ต้องโอนซ้ำ",
  issues: {
    slip: {
      required: "เลือกรูปสลิปก่อน",
      not_image: "เปิดไฟล์นี้เป็นรูปไม่ได้ เลือกรูปสลิปอีกครั้ง",
      too_big: "รูปใหญ่เกินไป ลองแคปหน้าจอสลิปแทน",
      already_waiting: "มีสลิปรอคนถือเงินตรวจอยู่แล้ว",
      settling: "ตอนนี้กำลังเคลียร์เงินอยู่ โอนตามรายการในหน้าเคลียร์เงินได้เลย",
      too_many_today: "วันนี้ทริปนี้ส่งสลิปครบจำนวนแล้ว ส่งอีกทีพรุ่งนี้ ไม่ต้องโอนซ้ำ",
    },
    slipId: {
      invalid: "รูปนี้หมดเวลาแล้ว เลือกรูปสลิปใหม่อีกครั้ง",
    },
    other: "ส่งสลิปไม่สำเร็จ ลองอีกครั้ง",
  },
};
