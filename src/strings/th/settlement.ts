// The Settlement (SUC-27): one set of transfers that brings every Balance to zero, in the Settling phase.
// Inside the app only, so amounts and Balances show here (never on a share card or in a group). A
// transfer is done when the person receiving it taps ได้รับแล้ว; there is no Slip check. Money left in
// the Pool wallet is paid out by the Money holder in the same set, as "กองกลาง".
export const settlement = {
  /** A party that is the Pool wallet. The Money holder pays or receives for it. */
  pool: "กองกลาง",
  poolBy: "กองกลาง ({name}โอน)",
  poolTo: "กองกลาง ({name}รับ)",
  me: "{name} (ฉัน)",

  // Before the Settlement exists (Trip home, Settling).
  start: {
    title: "เคลียร์เงิน",
    body: "ทริปจบแล้ว กดเริ่มเพื่อดูว่าใครต้องโอนให้ใคร แอปคิดให้โอนน้อยครั้งที่สุด และรวมเงินที่เหลือในกองกลาง สำรองจ่าย และจ่ายแยกไว้แล้ว",
    button: "เริ่มเคลียร์เงิน",
    pending: "กำลังคิดรายการโอน…",
    /** Everyone else, until the Trip creator or the Money holder starts it. {names}: theirs. */
    waiting: "รอ{names} กดเริ่มเคลียร์เงิน",
    namesJoin: "หรือ",
    failed: "เริ่มไม่สำเร็จ ลองอีกครั้ง",
  },

  // The Trip home section once it exists.
  section: {
    pay: "ที่ฉันต้องโอน",
    /** SUC-87, beside the title: how many people the viewer still pays, and how much in all. */
    paySummary: "{count} คน · {amount}",
    payHelp: "กดคัดลอกแล้ววางในแอปธนาคาร ชื่อในแอปธนาคารต้องตรงกับชื่อบัญชีที่นี่",
    /** SUC-87, on a card: today's "โอนแล้ว", by the receiver's name. It does not close the transfer. */
    sentButton: "โอนให้{name}แล้ว",
    /** After it, until the receiver confirms. */
    waitingLine: "รอ{name}กดยืนยันว่าเงินเข้าแล้ว",
    receive: "ที่ฉันจะได้รับ",
    payTo: "โอนให้ {name}",
    payFromPool: "โอนจากกองกลางให้ {name}",
    receiveFrom: "รับจาก {name}",
    receiveIntoPool: "รับเข้ากองกลางจาก {name}",
    youConfirm: "คุณกดยืนยันเมื่อเงินเข้า",
    /** SUC-82: under a row the viewer pays to a Name-only Member. */
    confirmsOnBehalf: "{confirmer}ยืนยันแทน{name}",
    /** SUC-82: transfers to a Name-only Member the viewer confirms for them. */
    waitingForYou: "รอคุณยืนยันแทน",
    nothing: "คุณไม่ต้องโอนหรือรับเงิน ยอดของคุณลงตัวแล้ว",
    allDone: "รายการของคุณเคลียร์ครบแล้ว",
    whole: "ทั้งทริป",
    seeAll: "ดูทั้งหมด",
    progress: "เคลียร์แล้ว {done} จาก {total} รายการ",
    /** For a receiver with no Receiving method on file, over the way in to add one (SUC-38, SUC-87). */
    addAccount: "ใส่บัญชีรับเงิน พร้อมเพย์หรือบัญชีธนาคาร คนที่โอนให้คุณจะกดคัดลอกได้เลย",
    /** For a receiver with one: what the people paying them see. {method}: masked ("กสิกรไทย ···· 7890"). */
    shownAs: "คนที่โอนให้คุณเห็น {method}",
    change: "เปลี่ยน",
  },

  status: {
    todo: "ยังไม่โอน",
    sent: "แจ้งว่าโอนแล้ว",
    received: "ได้รับแล้ว",
  },

  /** A record changed after the Settlement was made: what is done stays, the rest was worked out again. */
  recalculated: {
    title: "รายการโอนเปลี่ยนเมื่อ {date}",
    body: "มีคนแก้รายการเงินหลังเริ่มเคลียร์เงิน โอนที่ยืนยันแล้วยังนับอยู่ ไม่ต้องโอนซ้ำ ที่เหลือแอปคิดใหม่แล้ว ดูรายการโอนของคุณด้านล่าง",
  },

  // Every transfer, for everyone (S06c progress).
  list: {
    /** The screen's TopBar. */
    screenTitle: "รายการโอนทั้งหมด",
    title: "ใครโอนให้ใคร",
    count: "{count} รายการ",
    /** When every transfer is received. */
    allReceived: "ได้รับครบทุกรายการแล้ว ยอดของทุกคนเป็น ฿0",
    /** Until then. */
    closeHint: "เมื่อได้รับครบทุกรายการ คนสร้างทริปปิดทริปได้",
    empty: "ไม่มีรายการโอน ยอดของทุกคนลงตัวแล้ว",
    from: "{from} → {to}",
  },

  // The payer's sheet (S15 pay).
  pay: {
    title: "โอนเคลียร์เงิน",
    to: "โอนให้ {name}",
    fromPool: "โอนจากกองกลางให้ {name}",
    qrLabel: "QR พร้อมเพย์ {amount} ให้{name}",
    qrTo: "{name} · {masked}",
    amountInQr: "ยอดอยู่ใน QR แล้ว",
    longPressSave: "กดค้างที่ QR เพื่อบันทึกรูป",
    /** SUC-82: a Name-only Member has no account here, so no PromptPay to add and no chat to ask in. */
    noQrTitleNameOnly: "{name}ไม่มีพร้อมเพย์ในทริป",
    noQrBodyNameOnly: "จ่าย{name}ทางที่สะดวก เช่นเงินสด หรือถามเลขบัญชีจาก{name}เอง",
    note: "โอนแล้วกด “โอนแล้ว” {name}จะเป็นคนยืนยันว่าได้รับ",
    sent: "โอนแล้ว",
    sending: "กำลังแจ้ง…",
    /** After โอนแล้ว, until the receiver confirms. */
    waiting: "แจ้ง{name}แล้วเมื่อ {when} · รอ{name}ยืนยัน",
    // SUC-82: the receiver is a Name-only Member. {confirmer}: who confirms on their behalf.
    noteOnBehalf: "โอนแล้วกด “โอนแล้ว” {name}ไม่มีบัญชี LINE ในทริป {confirmer}จะยืนยันแทน",
    waitingOnBehalf: "แจ้งแล้วเมื่อ {when} · รอ{confirmer}ยืนยันแทน{name}",
    /** Nobody else can confirm: the payer's own tap closes it (after the confirm step). */
    noteSolo: "ไม่มีใครในทริปยืนยันแทน{name}ได้ กด “โอนแล้ว” แล้วรายการนี้จะเคลียร์เลย",
    sentSolo: "โอนแล้ว เคลียร์รายการนี้",
    close: "ปิด",
  },

  // SUC-82: the payer takes back โอนแล้ว, until the transfer is confirmed received.
  undo: {
    button: "ยกเลิก “โอนแล้ว”",
    help: "กดผิด หรือยังไม่ได้โอนจริง ยกเลิกได้จนกว่าจะมีคนยืนยันว่าได้รับ",
    busy: "กำลังยกเลิก…",
    toast: "ยกเลิกแล้ว รายการนี้กลับเป็นยังไม่โอน",
    tooLate: "ยกเลิกไม่ได้ {name}ยืนยันว่าได้รับแล้ว",
    tooLateOnBehalf: "ยกเลิกไม่ได้ {confirmer}ยืนยันแทน{name}แล้ว",
  },

  // SUC-82: confirming for a Name-only Member (the Trip creator, else another Member; S15 receive layout).
  onBehalf: {
    /** {confirmer} when it is not one named person. */
    anotherMember: "สมาชิกคนอื่น",
    title: "ยืนยันแทน{name}",
    notSent: "{payer}ยังไม่ได้แจ้งว่าโอน",
    body: "{name}ไม่มีบัญชี LINE ในทริป กดยืนยันเมื่อรู้แน่ว่าเงินถึง{name}แล้ว เช่นถาม{name}ก่อน",
    button: "ยืนยันแทนว่าได้รับแล้ว",
    // The confirm step: it is final.
    confirmTitle: "ยืนยันแทน{name}?",
    confirmBody: "{payer} → {name} {amount} จะเคลียร์ และแก้กลับไม่ได้ ประวัติจะบันทึกว่าคุณยืนยันแทน",
    /** The payer closing their own, as nobody else can confirm. */
    confirmBodySolo: "{payer} → {name} {amount} จะเคลียร์ และแก้กลับไม่ได้ ประวัติจะบันทึกว่าไม่มีใครยืนยันแทนได้",
    confirm: "ยืนยันแทน",
    /** The payer's own confirm step: they confirm for nobody, so it says what the tap does. */
    confirmTitleSolo: "เคลียร์รายการนี้?",
    confirmSolo: "โอนแล้ว เคลียร์",
    notYet: "ยังก่อน",
  },

  // The receiver's sheet (S15 receive).
  receive: {
    title: "รับเงินเคลียร์",
    from: "รับเงินจาก {name}",
    intoPool: "รับเข้ากองกลางจาก {name}",
    sentAt: "{name}แจ้งว่าโอนแล้ว {when}",
    notSent: "{name}ยังไม่ได้แจ้งว่าโอน กดยืนยันได้เลยถ้าเงินเข้าแล้ว",
    check: "เช็กยอดในแอปธนาคารก่อนกดยืนยัน",
    confirm: "ได้รับแล้ว",
    confirming: "กำลังยืนยัน…",
  },

  /** Someone who neither pays nor receives it opens a transfer. */
  view: {
    title: "รายการโอน",
    waitingFor: "รอ{name}กดยืนยันว่าได้รับ",
    /** SUC-82: the receiver is a Name-only Member. */
    waitingOnBehalf: "รอ{confirmer}ยืนยันแทน{name}",
  },

  // Both sides, once the receiver confirmed (S15 done).
  done: {
    stamp: "เคลียร์แล้ว",
    title: "เคลียร์รายการนี้แล้ว",
    line: "{from} → {to} {amount}",
    confirmedBy: "{name}ยืนยัน {when}",
    /** SUC-82: confirmed for a Name-only Member; or closed by its payer, as nobody else could. */
    confirmedOnBehalf: "{confirmer}ยืนยันแทน{name} {when}",
    clearedSolo: "เคลียร์เมื่อ {when} · ไม่มีใครยืนยันแทนได้",
    finish: "เสร็จ",
  },

  // Errors from the sheets.
  changed: {
    title: "รายการโอนเปลี่ยนก่อนคุณบันทึก",
    body: "มีคนแก้รายการเงิน แอปเลยคิดรายการโอนใหม่ ที่คุณเพิ่งกดยังไม่ได้บันทึก โหลดรายการโอนล่าสุด แล้วทำอีกครั้ง",
    action: "โหลดรายการโอนล่าสุด",
  },
  /** C7 progress, shared to the group as text: counts only, never an amount or a name. */
  share: {
    button: "แชร์ความคืบหน้าในกลุ่ม",
    text: "ทริป “{trip}” เคลียร์เงินแล้ว {done} จาก {total} รายการ เปิดดูรายการของคุณ: {url}",
    textDone: "ทริป “{trip}” เคลียร์เงินครบ {total} รายการแล้ว ดูรายการ: {url}",
  },
  /** The reads disagreed twice (a record was changing): nothing was saved. */
  tryAgain: {
    title: "ยังแสดงรายการโอนไม่ได้",
    body: "มีคนกำลังแก้รายการเงินอยู่ ไม่มีอะไรของคุณเปลี่ยน รอสักครู่แล้วกดโหลดใหม่",
    action: "โหลดใหม่",
  },
  forbidden: "รายการนี้ไม่ใช่ของคุณ",
  closed: "ทริปนี้ปิดแล้ว แก้ไขไม่ได้",
  failed: "บันทึกไม่สำเร็จ ลองอีกครั้ง",
} as const;
