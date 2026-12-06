// One Trip's pages.
export const trip = {
  phase: { "pre-trip": "ก่อนเดินทาง", trip: "ระหว่างทริป", settling: "ช่วงเคลียร์เงิน", closed: "ปิดทริปแล้ว" },
  back: "ทริปของฉัน",
  members: "สมาชิก",
  // S17 Trip settings (Trip creator only). This ticket edits the look; the Money holder is SUC-9.
  settings: {
    title: "ตั้งค่าทริป",
    look: "หน้าตาทริป",
    save: "บันทึก",
    saving: "กำลังบันทึก…",
    failed: "บันทึกไม่สำเร็จ",
    failedBody: "ลองอีกครั้ง ที่เลือกไว้ยังอยู่ครบ",
  },
  // SUC-79: the Trip creator edits the Trip's name, destination and dates. The field labels and the
  // messages under the fields are Create trip's (createTrip.details, createTrip.errors).
  details: {
    /** The first section of Trip settings. Its one row: the Trip's name over "{destination} · {dates}". */
    section: "รายละเอียดทริป",
    rowSub: "{destination} · {dates}",
    creatorOnly: "เฉพาะคนสร้างทริปแก้ได้",
    title: "แก้รายละเอียดทริป",
    nameHelp: "ชื่อนี้ขึ้นในกลุ่ม LINE อย่าใส่ชื่อคน",
    datesHelp: "เปลี่ยนวันที่แล้ว กำหนดการและสรุปรายวันจะตามวันใหม่",
    lookHint: "ตัวย่อ 3 ตัวและสีทริปแก้ได้ที่ “หน้าตาทริป” ในตั้งค่า",
    saved: "บันทึกรายละเอียดทริปแล้ว",
    /** Under the dates in place of the help line, when they can't change. On a Closed or archived Trip nothing can, so those two lines say so. */
    datesLocked: {
      settlement: "เริ่มเคลียร์เงินแล้ว แก้วันที่ไม่ได้",
      closed: "ทริปปิดแล้ว แก้รายละเอียดไม่ได้",
      archived: "ทริปเก็บเข้าคลังแล้ว แก้รายละเอียดไม่ได้",
    },
    /**
     * The same three arrived while the form was open, and the save was refused (ChangedNotice, above the
     * fields, no button: the form reloads by itself). The body is `body`; once the Settlement has started
     * `stillEditable` follows it, as the name and destination still save.
     */
    changedWhileEditing: {
      title: {
        settlement: "เริ่มเคลียร์เงินแล้วระหว่างที่คุณแก้อยู่",
        closed: "ทริปปิดแล้วระหว่างที่คุณแก้อยู่",
        archived: "ทริปเก็บเข้าคลังแล้วระหว่างที่คุณแก้อยู่",
      },
      body: "ที่คุณแก้ไว้ยังไม่ได้บันทึก",
      stillEditable: "ชื่อทริปกับที่หมายยังแก้ได้ กดบันทึกอีกครั้ง",
    },
    /**
     * The new dates leave Itinerary items out. {items}: at most three by name, "ดอยสุเทพ (3 ม.ค.) และ
     * ตลาดวโรรส (4 ม.ค.)", or "หนึ่ง (3 ม.ค.), สอง (4 ม.ค.), สาม (5 ม.ค.) และอีก 2 รายการ".
     */
    itineraryOutside: {
      title: "วันที่ใหม่ไม่ครอบกำหนดการ {count} รายการ",
      body: "{items} ย้ายหรือลบ {count} รายการนี้ในกำหนดการก่อน แล้วค่อยเปลี่ยนวันที่",
      item: "{title} ({date})",
      separator: ", ",
      and: " และ ",
      more: " และอีก {count} รายการ",
    },
    /** Someone who is not the Trip creator sent a save. */
    notCreator: "เฉพาะคนสร้างทริปแก้รายละเอียดได้",
  },
};
