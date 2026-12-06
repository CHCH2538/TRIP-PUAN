// Design system components (src/components/tp, SUC-34).
export const tp = {
  back: "ย้อนกลับ",
  close: "ปิด",
  busy: "รอสักครู่…",
  steps: "ขั้นที่ {current} จาก {total}",
  paid: "จ่ายแล้ว",
  unpaid: "ยังไม่จ่าย",
  tripMenu: "เมนูทริป",
  pendingCount: "{count} รายการรออนุมัติ",
  waitingForYou: "{count} รายการรอคุณตอบ",
  addTrip: "สร้างทริป",
  progress: "{value}%",
  reasonFrom: "เหตุผลจาก{name} (คนถือเงิน)",
  chatKicker: "ทริปป่วน · {trip}",
  qrLabel: "QR พร้อมเพย์",
  offline: {
    title: "เชื่อมต่อไม่ได้",
    body: "เช็กอินเทอร์เน็ตแล้วลองอีกครั้ง",
    retry: "ลองอีกครั้ง",
    retrying: "กำลังลองใหม่…",
  },
  /** DateRangeField and its sheet (SUC-88): one picker for a range of days. Tap the start, then the end. */
  dateRange: {
    /** The closed field with nothing picked. */
    placeholder: "เลือกวันไปและวันกลับ",
    /**
     * The closed field's value: "3–7 เม.ย. · 5 วัน". The no-break spaces keep "· 5 วัน" on one line
     * at 320px (designer, PR #267); `use` below has them too.
     */
    value: "{range} ·\u00A0{days}\u00A0วัน",
    start: "วันไป",
    end: "วันกลับ",
    /** In the วันไป or วันกลับ box until that day is picked. */
    tapToPick: "แตะเลือก",
    /** The line under the two boxes, by what is picked so far. Read out after each tap. */
    hint: {
      none: "แตะวันไป",
      start: "แตะวันกลับ ถ้าไปวันเดียว แตะวันเดิมอีกครั้ง",
      range: "แตะวันอื่นเพื่อเริ่มเลือกใหม่",
    },
    use: "ใช้ {range} ·\u00A0{days}\u00A0วัน",
    /** The button until both days are picked. */
    pickEndFirst: "เลือกวันกลับก่อน",
    months: ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"],
    /** A month of another year than this one: "มกราคม 2570". */
    monthYear: "{month} {year}",
    /** Sunday first, as Thai calendars do. */
    weekdays: ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"],
    /** The same seven days in full, for screen readers. */
    weekdayNames: ["วันอาทิตย์", "วันจันทร์", "วันอังคาร", "วันพุธ", "วันพฤหัสบดี", "วันศุกร์", "วันเสาร์"],
    /** A day's spoken name, "28 ธันวาคม 2569", then what it is in the range. */
    day: "{day} {month} {year}",
    dayStart: "{date}, วันไป",
    dayEnd: "{date}, วันกลับ",
    /** A one-day range. */
    dayStartAndEnd: "{date}, วันไปและวันกลับ",
    dayInRange: "{date}, อยู่ในช่วง",
  },
};
