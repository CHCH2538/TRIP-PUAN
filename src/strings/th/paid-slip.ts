// The eye button on a paid row that opens its Slip, and the full-screen Slip behind it (SUC-117). Its own small
// area, so the Pool log and a Collection don't carry the whole Approvals text (SUC-108).
export const paidSlip = {
  /** The eye's spoken name. */
  view: "ดูสลิปของ{name}",
  /** The picture's alt. */
  alt: "สลิปของ{name}",
  viewer: {
    title: "รูปสลิป",
    close: "ปิดรูปสลิป",
    failed: "โหลดรูปไม่ได้",
    failedBody: "อาจเป็นเพราะสัญญาณเน็ต รูปสลิปยังเก็บไว้ครบ ไม่ได้หายไป",
  },
  /** Paid in parts: one Slip per part, the newest first. */
  count: "สลิป {n} จาก {total}",
  newer: "สลิปที่ใหม่กว่า",
  older: "สลิปที่เก่ากว่า",
};
