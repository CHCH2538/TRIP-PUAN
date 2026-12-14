// Create trip (S03) and the look picker it shares with Trip settings (S17).
export const createTrip = {
  title: "สร้างทริป",
  steps: { details: "รายละเอียด", look: "หน้าตาทริป", money: "เงิน" },
  next: "ต่อไป",
  submit: "สร้างทริป",
  submitting: "กำลังสร้างทริป…",
  fix: "แก้ {count} ช่องก่อนสร้างทริป",
  fixBody: "ดูข้อความใต้ช่องที่มีปัญหา",
  failed: "สร้างทริปไม่สำเร็จ",
  failedBody: "ลองอีกครั้ง ที่กรอกไว้ยังอยู่ครบ",
  tooManyTrips: "มีทริปที่ยังไม่ปิดครบ {max} ทริปแล้ว",
  tooManyTripsBody: "สร้างทริปใหม่ได้เมื่อมีทริปปิดไป",
  /** SUC-40: at most 5 new Trips an hour per person. */
  rateLimited: "สร้างทริปถี่ไปหน่อย",
  rateLimitedBody: "รอไม่เกิน 1 ชั่วโมงแล้วลองอีกครั้ง ที่กรอกไว้ยังอยู่ครบ",
  details: {
    name: "ชื่อทริป",
    namePlaceholder: "เช่น โตเกียว 5 วัน",
    /** SUC-77: the Trip name is the kicker of every LINE group card. */
    nameHelp: "ชื่อนี้ขึ้นในกลุ่ม LINE อย่าใส่ชื่อคน",
    destination: "ไปที่ไหน",
    destinationPlaceholder: "เช่น โตเกียว ญี่ปุ่น",
    /** SUC-68 place search: said politely to screen readers as the rows change. */
    placesFound: "พบ {count} ที่",
    /** SUC-68: nothing on the airport list matches. Information, not an error. */
    placeNotFound: "ไม่เจอ “{typed}” ในรายการสนามบิน",
    placeNotFoundBody: "ใช้ชื่อนี้ได้เลย ตัวย่อ 3 ตัวตั้งเองในขั้นต่อไป",
    /** SUC-68: under the field once a row is picked. {airport}: look.airport, or the airport's English name. */
    codePicked: "ตัวย่อทริป {code} ({airport}) · แก้ได้ในขั้นต่อไป",
    /** One field for the start and the end (SUC-88). Also the date range sheet's title. */
    dates: "วันที่เดินทาง",
  },
  look: {
    previewName: "ชื่อทริป",
    previewMembers: "1 คน",
    /** The word over the preview tile: it shows the look, it is not a Trip to open (SUC-74). */
    previewCaption: "ตัวอย่าง",
    code: "ตัวย่อ 3 ตัว",
    codeFollows: "ตามปลายทาง เปลี่ยนปลายทางแล้วตัวย่อเปลี่ยนตาม หรือพิมพ์เองได้",
    /** codeFollows, naming the airport the code comes from (A-25). {place}: airport or airportInCity. */
    codeFollowsAirport: "ตามปลายทาง ({place}) เปลี่ยนปลายทางแล้วตัวย่อเปลี่ยนตาม หรือพิมพ์เองได้",
    airport: "สนามบิน{airport}",
    airportInCity: "สนามบิน{airport} {city}",
    codeNoSuggestion: "พิมพ์ตัวอักษรอังกฤษ 3 ตัว เช่น รหัสสนามบินที่จะไป",
    codeTyped: "ตั้งเองแล้ว เปลี่ยนปลายทางก็ไม่เปลี่ยนตาม",
    useSuggestion: "ใช้ {code} ตามปลายทาง",
    colour: "สีทริป",
    shuffle: "สุ่มให้",
    mix: "ผสมสีเอง · 3 โทน ทุกเฉดสี",
    mixSwatch: "สีที่ผสมเอง {tone}",
    hue: "เฉดสี",
    /** What the hue slider says instead of its number: "ฟ้า · สด". */
    hueValue: "{hue} · {tone}",
    tone: "โทน",
    stickers: "สติกเกอร์ · {count} แบบ",
    stickerTabs: "หมวดสติกเกอร์",
    later: "เปลี่ยนได้ทุกอย่างภายหลังในตั้งค่าทริป",
  },
  money: {
    /** SUC-86 (designer 12288, Thai terms 12322): who holds the Pool money, then which account is the Trip account. */
    holder: {
      question: "ใครถือเงินกองกลาง",
      me: "ฉันถือเอง",
      meSub: "เงินกองกลางเข้าบัญชีที่ฉันเลือก",
      later: "คนอื่น หรือยังไม่รู้",
      laterSub: "ชวนเพื่อนเข้าทริปก่อน แล้วค่อยเลือก",
    },
    account: {
      label: "บัญชีทริป",
      /** Shown only when the creator has a Personal account saved. */
      personal: "ใช้บัญชีส่วนตัวของฉัน",
      /** The Personal option's second line for a PromptPay. A bank account is `myPromptPay.method.bankSaved`. */
      personalPromptPay: "พร้อมเพย์ ···· {last4}",
      separate: "บัญชีแยกสำหรับทริปนี้",
      separateSub: "พิมพ์เอง หรืออ่านจาก QR ธนาคาร",
      help: "เลือกแล้วเป็นบัญชีของทริปนี้ ถ้าเปลี่ยนบัญชีส่วนตัวทีหลัง ทริปนี้ไม่เปลี่ยนตาม",
    },
    promptPay: "พร้อมเพย์ของบัญชีทริป",
    promptPayPlaceholder: "เบอร์มือถือที่ผูกพร้อมเพย์",
    promptPayHelp: "เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก",
    promptPayNationalId: "เลขบัตรประชาชนใช้ได้ แต่ถ้ามีเบอร์มือถือที่ผูกพร้อมเพย์ ใช้เบอร์ดีกว่า",
    collections: "รอบเก็บเงิน (ไม่ใส่ก็ได้)",
    collection: "เก็บเงินรอบที่\u00a0{number}",
    removeCollection: "ลบเก็บเงินรอบที่\u00a0{number}",
    collectionAmount: "ต่อคน",
    collectionDue: "ครบกำหนด",
    addCollection: "เพิ่มรอบเก็บเงิน",
    total: "รวมต่อคน",
    collectionsHelp: "ทุกคนจ่ายเท่ากัน สมาชิกเห็นทุกรอบตอนเข้าร่วม บอทเตือนก่อนครบกำหนดแต่ละรอบ ข้ามไปก่อนแล้วเพิ่มทีหลังในหน้าทริปก็ได้",
    /** SUC-111: a round is one Collection, or repeats every week or month (ADR 0012), as on S07. */
    repeat: {
      label: "เก็บกี่ครั้ง",
      once: "ครั้งเดียว",
      weekly: "ทุกสัปดาห์",
      monthly: "ทุกเดือน",
    },
    perWeek: "ต่อคนต่อสัปดาห์",
    perMonth: "ต่อคนต่อเดือน",
    firstDue: "ครบกำหนดครั้งแรก",
    until: "เก็บถึงวันที่ (ไม่ใส่ก็ได้)",
    target: "เก็บจนครบคนละ (ไม่ใส่ก็ได้)",
    stopHelp: "ใส่อย่างน้อยหนึ่งช่อง ถ้าใส่ทั้งสองช่อง จะหยุดเมื่อถึงอันไหนก่อน",
    /** The live plan under a repeating round: how many, the last due date, and the last round's amount. */
    plan: "เก็บ {count} ครั้ง ครั้งสุดท้าย {date}",
    planLastSmaller: "เก็บ {count} ครั้ง ครั้งสุดท้าย {date} จ่าย {amount}",
  },
  errors: {
    name: "ใส่ชื่อทริป",
    destination: "ใส่ว่าไปที่ไหน",
    dates: "เลือกวันไปและวันกลับ",
    beforeStart: "วันกลับต้องไม่ก่อนวันเริ่ม",
    /** SUC-93, the Trip input limits (designer, Jira 12335). {days}: TRIP_MAX_DAYS. */
    datesTooLong: "ทริปยาวได้ไม่เกิน {days} วัน เลือกวันกลับให้ใกล้ขึ้น",
    datesTooFar: "วันที่ไกลจากวันนี้เกินไป เลือกวันที่ใกล้กว่านี้",
    /** SUC-93: under the name or the destination. The character can't be seen, so it says to type again. */
    badCharacter: "มีอักขระที่ใช้ไม่ได้ ซึ่งมักมากับข้อความที่วางมา ลบแล้วพิมพ์ใหม่",
    code: "ใส่ตัวอักษรอังกฤษ 3 ตัว",
    promptPayRequired: "ใส่เบอร์มือถือหรือเลขบัตรประชาชนที่ผูกพร้อมเพย์",
    promptPayInvalid: "ใช้เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก ที่ผูกพร้อมเพย์",
    /** The server refused a QR the browser had read: the picture is gone, so ask to type. */
    promptPayQr: "ใช้ QR นี้ไม่ได้ พิมพ์เบอร์มือถือหรือเลขบัตรประชาชนที่ผูกพร้อมเพย์แทน",
    collectionAmount: {
      required: "ใส่จำนวนเงินต่อคน",
      invalid: "ใส่เป็นตัวเลข เช่น 1,500",
      too_small: "ใส่จำนวนเงินมากกว่า ฿0",
    },
    collectionDue: {
      required: "เลือกวันครบกำหนด",
      invalid: "เลือกวันจากปฏิทิน",
      past: "วันครบกำหนดต้องเป็นวันนี้หรือหลังจากนี้",
    },
    /** SUC-111: a repeating round's stops, as S07 says them. */
    collectionUntil: {
      invalid: "เลือกวันจากปฏิทิน",
      before_first: "วันสุดท้ายต้องไม่ก่อนวันครบกำหนดครั้งแรก",
    },
    collectionTarget: {
      invalid: "ใส่เป็นตัวเลข เช่น 6,000",
      too_small: "ใส่จำนวนเงินมากกว่า ฿0",
    },
    collectionStop: {
      required: "ใส่วันที่เก็บถึง หรือจำนวนที่ต้องเก็บให้ครบ",
      too_many: "เก็บได้ไม่เกิน 24 ครั้ง ลดวันที่ หรือเพิ่มจำนวนต่อครั้ง",
      too_big: "รอบเก็บเงินเยอะเกินกว่าจะบันทึกทีเดียว ลดจำนวนครั้ง แล้วเพิ่มที่เหลือในหน้าทริปทีหลัง",
      too_many_plans: "สร้างรอบที่เก็บซ้ำได้ไม่เกิน 3 รอบ",
      invalid: "เช็กรอบนี้อีกครั้ง",
    },
  },
};
