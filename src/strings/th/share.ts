// Share cards (SUC-42): the "แชร์ในกลุ่ม" button's feedback, and the text of the LINE cards a person
// sends with LIFF shareTargetPicker (ui-v1 C1, C2). The cards' kicker is tp.chatKicker.
// Group rule (SUC-77): a share card carries no Member name and no ฿ figure of any kind.
export const share = {
  opening: "กำลังเปิด LINE…",
  sent: "แชร์ในกลุ่มแล้ว",
  cancelled: "ยังไม่ได้แชร์ กดแชร์ได้อีกครั้ง",

  /** C1 Trip invite. */
  invite: {
    title: "ชวนเข้าทริป",
    alt: "ชวนเข้าทริป{trip}",
    route: "เส้นทาง",
    dates: "วันที่",
    join: "เข้าร่วมทริป",
  },

  /** C2 Collection started. */
  collectionStarted: {
    title: "เริ่มเก็บเงินรอบที่\u00a0{number}",
    alt: "{trip}: {title} · {count} คน · ภายใน {date}",
    due: "ภายใน",
    from: "เก็บจาก",
    fromValue: "{count} คน",
    /** In place of any amount (SUC-77): each Member sees their own behind the button. */
    amountInApp: "กดจ่ายเลยเพื่อดูว่าคุณต้องจ่ายเท่าไร",
    pay: "จ่ายเลย",
  },

  /** "แชร์ในกลุ่ม" on the Settling home (C6) and the Closed home (C7b). */
  inGroup: "แชร์ในกลุ่ม",

  /** C6 Settlement started. Counts only (SUC-77): no Balance, no transfer amount, no total, no name. */
  settlementStarted: {
    title: "ทริปจบแล้ว ได้เวลาเคลียร์เงิน",
    alt: "{trip}: {title} · {count} รายการโอน",
    transfers: "รายการโอน",
    transfersValue: "{count} รายการ",
    open: "ดูว่าต้องโอนให้ใคร",
  },

  /** C7a Settlement progress: counts only, never who is left. */
  settlementProgress: {
    title: "เคลียร์แล้ว {done} จาก {total} รายการ",
    alt: "{trip}: เคลียร์แล้ว {done} จาก {total} รายการ",
    left: "เหลือ",
    leftValue: "{left} รายการ",
    open: "ดูความคืบหน้า",
  },

  /** C7b Trip closed: in words, never "ทุกคนเหลือ ฿0" (that is a Balance row). */
  settlementClosed: {
    title: "เคลียร์ครบ ปิดทริป",
    alt: "{trip}: {title}",
    everyone: "ทุกคนเคลียร์ครบแล้ว",
    open: "ดูสรุปทริป",
    nextTrip: "ใช้ทริปป่วนกับทริปหน้า",
  },

  /**
   * SUC-45: after a confirmation that made a Collection fully paid, when the celebration card couldn't
   * go to the group by itself (no linked group, or the month's messages are used up).
   */
  celebration: {
    /** One Collection fully paid; {collection} is its name ("เก็บเงินรอบที่ 2" or the custom name). */
    titleCollection: "{collection} ครบแล้ว",
    /** Every Collection paid (the card C moment). */
    titleAll: "ครบทุกรอบแล้ว",
    body: "ยังไม่ได้ส่งเข้ากลุ่ม LINE แชร์ให้ทุกคนรู้ได้เลย ข้อความจะส่งในชื่อคุณ",
    button: "แชร์ในกลุ่ม",
  },
} as const;
