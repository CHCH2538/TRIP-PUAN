// Close a Trip (SUC-28). Only the Trip creator closes, in the Settling phase. A Closed Trip is read-only
// for good: every Member can still open it, nobody can change its money records, Members, Collections or
// Itinerary, in the app or through the bot. Closing before every transfer is received needs an explicit
// tick and is written to change history. Closed is the end of a Trip, not the same as Archived (SUC-46),
// which only puts a Trip away and can be undone.
export const closeTrip = {
  // The Trip home, Settling, under the Settlement.
  section: {
    title: "ปิดทริป",
    /** The Trip creator, every transfer received. */
    ready: "ได้รับครบทุกรายการแล้ว ยอดของทุกคนเป็น ฿0 ปิดทริปเพื่อเก็บบันทึกไว้แบบนี้",
    /** The Trip creator, some not received yet. {left}: how many. */
    notReady: "ยังได้รับไม่ครบ {left} รายการ ถ้าตกลงกันในกลุ่มแล้วก็ปิดได้",
    button: "ปิดทริป",
    /** Everyone else, once every transfer is received. {name}: the Trip creator. */
    waiting: "ได้รับครบทุกรายการแล้ว รอ{name}ปิดทริป",
  },

  // The sheet, every transfer received.
  sheet: {
    title: "ปิดทริปนี้?",
    points: [
      "ทุกคนยังเปิดดูทริปและบันทึกทั้งหมดได้",
      "เพิ่ม แก้ไข หรือลบรายการเงิน สมาชิก รอบเก็บเงิน และกำหนดการไม่ได้อีก ทั้งในแอปและผ่านบอท",
      "ลิงก์ชวนเพื่อนจะใช้ไม่ได้",
      "ปิดแล้วเปิดกลับไม่ได้",
    ],
    confirm: "ปิดทริป",
    pending: "กำลังปิดทริป…",
    cancel: "ยกเลิก",
  },

  // The same sheet when some transfers are not received yet: the explicit confirmation.
  unsettled: {
    title: "ยังได้รับไม่ครบ ปิดทริปเลยไหม?",
    lead: "ยังไม่มีใครกดยืนยันว่าได้รับ {left} จาก {total} รายการนี้:",
    row: "{from} → {to}",
    points: [
      "รายการที่ค้างจะอยู่แบบนี้ กดยืนยันภายหลังไม่ได้",
      "ทุกคนจะเห็นว่าทริปปิดตอนยังได้รับไม่ครบ",
      "ประวัติการแก้ไขจะบันทึกว่าคุณปิดทริปตอนยังไม่ครบ",
    ],
    agree: "ตกลงกันในกลุ่มแล้วว่าปิดได้",
    agreeSub: "เช่น โอนกันนอกแอปแล้ว หรือยกยอดนี้ให้กัน",
    /** Under the disabled button until the box is ticked. */
    agreeFirst: "ติ๊กช่องด้านบนก่อน ปุ่มปิดทริปจึงจะกดได้",
    confirm: "ปิดทริปทั้งที่ยังไม่ครบ",
  },
  /** The open transfers' pills, as the Settlement shows them. */
  status: { todo: "ยังไม่โอน", sent: "แจ้งว่าโอนแล้ว" },

  // Errors from the sheet.
  changed: {
    title: "รายการโอนเปลี่ยนก่อนคุณปิดทริป",
    body: "มีคนยืนยันหรือแก้รายการเงินระหว่างนี้ ทริปยังไม่ได้ปิด โหลดรายการโอนล่าสุด ดูให้ครบแล้วค่อยปิดอีกครั้ง",
    action: "โหลดรายการโอนล่าสุด",
  },
  forbidden: "เฉพาะคนสร้างทริปปิดทริปได้",
  failed: "ปิดทริปไม่สำเร็จ ลองอีกครั้ง",
  /** The toast after closing. No Trip name (the toast text rides in the URL). */
  toast: "ปิดทริปแล้ว",

  // A Closed Trip's home.
  closed: {
    /** The row into every transfer, read-only. */
    settlement: "รายการเคลียร์เงิน",
    settlementAll: "ได้รับครบ {total} รายการ",
    settlementPart: "ปิดตอนได้รับ {done} จาก {total} รายการ",
    /** The hero, in place of "ทุกคนเหลือ ฿0", when it was closed before every transfer was received. */
    heroUnsettled: "ยังค้าง {left} รายการ",
  },
} as const;
