// SUC-86: a Trip with no Trip account yet ("someone else, or not sure yet" at Create Trip). The Trip
// creator holds the Money holder role until another Member accepts it; no Collection can start and
// nobody can pay. EVERY title and body of that state is in this one block, so the words change in one
// place. Words: designer, SUC-86 comments 12288 and 12322; the lines that say who holds the money
// meanwhile: PM, SUC-84 comment 12353 (verbatim).
// Thai terms: คนถือเงิน = Money holder, คนสร้างทริป = Trip creator, รอบเก็บเงิน = Collection.
export const noTripAccount = {
  /** 12353: the Trip creator, and every other Member. {creator}: the Trip creator's name. */
  holdsForNow: {
    creator: "ยังไม่ได้เลือกคนถือเงิน คุณถือเงินไปก่อน จนกว่าจะมีคนรับเป็นคนถือเงิน",
    member: "ยังไม่ได้เลือกคนถือเงิน {creator} (คนสร้างทริป) ถือเงินไปก่อน",
    /** A sub line or a row: the short form. */
    short: "{creator} ถือเงินไปก่อน",
  },

  /** Trip home: the one sun Banner (wallet icon). Its title is `holdsForNow`, by reader. */
  banner: {
    creatorBody: "เลือกคนถือเงินก่อน ถึงจะเริ่มเก็บเงินได้ ระหว่างนี้ยังไม่มีใครต้องจ่าย",
    /** The Trip creator's button on the Banner: to the Members screen. */
    choose: "เลือกคนถือเงิน",
    memberBody: "รอ{creator} (คนสร้างทริป) เลือกคนถือเงิน ตอนนี้ยังไม่ต้องจ่ายอะไร",
    /** A Member was asked and has not answered. {name}: that Member. For everyone but them. */
    askedTitle: "รอ{name}ตอบรับเป็นคนถือเงิน",
    askedBody: "{name}ต้องเลือกบัญชีรับเงินแล้วกดตกลงก่อน ถึงจะเริ่มเก็บเงินได้",
  },

  /** Trip home: the Money holder row, where the Collections would be. Its title is `holdsForNow.short`. */
  row: {
    section: "คนถือเงิน",
    /** The Trip creator's row links to the Members screen. */
    creatorSub: "เลือกได้ที่หน้าสมาชิก",
    memberSub: "คนสร้างทริปเป็นคนเลือก",
    /** Under the asked Member's name. */
    askedSub: "รอตอบรับเป็นคนถือเงิน",
  },

  /**
   * Trip home, after a Pool expense on a Trip with no Trip account: the role is locked with the Trip
   * creator, so the Banner changes and has no button. Words: designer, SUC-86 (PM's ruling). The creator
   * body has no second sentence ("add the Trip account to start collecting"): Trip home has no way to it.
   */
  locked: {
    creatorTitle: "คุณเป็นคนถือเงินของทริปนี้",
    creatorBody: "มีรายจ่ายกองกลางแล้ว คนถือเงินเลยเปลี่ยนไม่ได้",
    memberTitle: "{creator} (คนสร้างทริป) เป็นคนถือเงินของทริปนี้",
    memberBody: "มีรายจ่ายกองกลางแล้ว คนถือเงินเลยเปลี่ยนไม่ได้ ตอนนี้ยังไม่ต้องจ่ายอะไร",
    rowTitle: "{creator} ถือเงิน",
    rowSub: "เปลี่ยนไม่ได้แล้ว",
  },

  /** Trip home: under the Pool wallet's amount. */
  poolSub: "ยังไม่มีรอบเก็บเงิน",

  /** The Pay screen opened from an old link: no QR, no number. Its title is `holdsForNow`, by reader. */
  payBody: "ยังจ่ายไม่ได้ รอคนสร้างทริปเลือกคนถือเงินก่อน",

  /** The bot, to a Slip sent on such a Trip. One line; may be read in a LINE group, so it names nobody (SUC-77). */
  bot: "ทริปนี้ยังไม่มีคนถือเงิน ยังจ่ายไม่ได้",

  /**
   * The "add Pool expense" form, above its save button: the Trip creator only (designer 12322 point 4).
   * The first Pool expense locks who the Money holder is, so it is said before. `link` opens the screen
   * where the Money holder is chosen.
   */
  poolExpense: {
    note: "ถ้าจะให้คนอื่นถือเงิน ตั้งคนถือเงินก่อนบันทึก หลังมีเงินเข้าออกกองกลางแล้วจะเปลี่ยนคนถือเงินไม่ได้",
    link: "ตั้งคนถือเงิน",
  },

  /** Create Trip, under "someone else, or not sure yet": said before the Trip exists. */
  create: {
    title: "ทริปนี้จะยังไม่มีคนถือเงิน",
    body: "สร้างทริปและชวนเพื่อนได้เลย เริ่มเก็บเงินได้เมื่อมีคนถือเงินที่ใส่บัญชีรับเงินแล้ว เลือกคนถือเงินได้ที่หน้าสมาชิก",
  },
};
