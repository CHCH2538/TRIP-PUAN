// SUC-102 B1: "จ่ายให้ใคร" (/trips/[id]/pay) and the rows it shares with the Trip home's pay box. The words are the
// designer's hand-off (Jira SUC-102, comment 12412). Reused as they are: pay.collection, tripHome.collections.pay
// and its pills, settlement.section.waitingLine and allDone, leftMember.payNote, pay.holderChanging*.
export const payScreen = {
  title: "จ่ายให้ใคร",
  body: "โอนแยกทีละคน แต่ละคนมี QR ของตัวเอง",
  row: {
    /** {holder}: the Money holder, named as such. */
    collectionSub: "ให้{holder} (คนถือเงิน) · ภายใน {date}",
    sideTitle: "จ่ายแยกคืน{name}",
    sideSub: "{n} รายการ · จ่ายตรงให้{name}",
    /** A Settlement transfer: who taps "ได้รับแล้ว". */
    transferSub: "{name}เป็นคนกดยืนยัน",
  },
  /** The Trip home's pay box ("ที่ต้องจ่าย"). Rows, empty state and the Left member's note are the pay screen's own. */
  box: {
    title: "ที่ต้องจ่าย",
    titleSettling: "ที่ต้องโอน",
    pay: "จ่าย {amount}",
    transfer: "โอน {amount}",
    later: "รอบถัดไป อีก {amount} · จ่ายล่วงหน้าได้ในหน้าจ่าย",
  },
  /** The primary: the first row. */
  pay: "จ่ายให้{name} {amount}",
  comeBack: "จ่ายแล้วกลับมาที่นี่ แล้วจ่ายคนถัดไป",
  /** The section of later Collections, each with its own "จ่าย {amount}". */
  early: "จ่ายล่วงหน้า",
  empty: {
    title: "ไม่มีอะไรต้องจ่ายตอนนี้",
    body: "จ่ายครบทุกรอบแล้ว",
    back: "กลับหน้าทริป",
  },
};
