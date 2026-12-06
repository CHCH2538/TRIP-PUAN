// A Member's own account for the Settlement (SUC-38), their Personal account (ADR 0008): PromptPay,
// typed or read from their own bank QR the same way as the Money holder's (SUC-48), or a bank account
// (SUC-87). One per person, used in every Trip. Only Members who owe them see it, and only while a Trip
// is Settling: a QR with the exact amount, or the bank and the last 4 digits. The picture is never
// kept. Only the Member themselves adds, changes or removes it.
export const myPromptPay = {
  /** SUC-87 (designer 12271): the screen holds either Receiving method. The rows that open it keep `row.title`. */
  title: "บัญชีส่วนตัวของฉัน",
  /** SUC-86 (designer 12326): under the title, so nobody takes this screen for the Trip account's. */
  screenLine: "ใช้กับทุกทริปของคุณ · ไม่ใช่บัญชีทริป",
  lead: "ใส่ไว้ ตอนเคลียร์เงินคนที่ต้องโอนให้คุณจะเห็นวิธีโอนในแอปเลย ไม่ต้องถามเลขบัญชีในแชต",

  /** Always on the screen, before anything is typed: who sees it, when. */
  who: {
    title: "ใครเห็นบ้าง",
    points: [
      "เฉพาะคนที่ต้องโอนให้คุณ และเฉพาะตอนเคลียร์เงิน",
      "ในแอปเห็นแค่ 4 ตัวท้าย คนอื่นในทริปไม่เห็น",
      "ใช้กับทุกทริปของคุณ เปลี่ยนหรือลบได้ทุกเมื่อ",
    ],
    /** In place of the second point while a bank account is chosen. */
    bankPoint: "คนโอนเห็นธนาคาร 4 ตัวท้าย และชื่อย่อ เลขเต็มกับชื่อเต็มไปถึงเขาเฉพาะตอนกดคัดลอก",
    /** Both methods. */
    notInGroup: "ไม่ขึ้นในกลุ่ม LINE",
  },

  /** SUC-87: PromptPay or a bank account, one at a time. Choosing the other replaces the first. */
  method: {
    how: "รับเงินทาง",
    promptPay: { label: "พร้อมเพย์", sub: "เบอร์มือถือหรือเลขบัตรประชาชน · คนโอนสแกน QR ได้" },
    bank: { label: "บัญชีธนาคาร", sub: "ธนาคาร เลขบัญชี และชื่อบัญชี · คนโอนกดคัดลอก" },
    /** A bank account on file, masked: the bank's short name (`banks`) and the last 4 digits. */
    bankSaved: "{bank} ···· {last4}",
    /** The same for a screen reader. */
    bankSavedSr: "{bank} ลงท้าย {last4}",
    /** A PromptPay on file, where a sentence names an account by its last 4 digits only. */
    promptPaySaved: "···· {last4}",
  },

  label: "เบอร์มือถือหรือเลขบัตรประชาชนที่ผูกพร้อมเพย์",
  help: "เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก",
  /** The QR had an amount in it: the Settlement sets each amount. */
  hadAmount: "QR นี้มีจำนวนเงินอยู่ด้วย ใช้แค่เลขบัญชี จำนวนเงินจะเป็นยอดที่แต่ละคนต้องโอนให้คุณ",
  save: "บันทึกบัญชีรับเงิน",
  saving: "กำลังบันทึก…",

  /** SUC-87: the bank account fields. No per-bank length is known, so none is named. */
  bank: {
    bankLabel: "ธนาคาร",
    pick: "เลือกธนาคาร",
    bankMissing: "เลือกธนาคาร",
    numberLabel: "เลขบัญชี",
    help: "10–15 หลัก ตามสมุดบัญชี ไม่ต้องใส่ขีด",
    invalid: "เลขบัญชีต้องมี 10–15 หลัก",
    nameLabel: "ชื่อบัญชี",
    nameHelp: "ชื่อตามสมุดบัญชี คนโอนใช้เทียบกับชื่อที่แอปธนาคารขึ้นก่อนกดโอน",
    nameMissing: "ใส่ชื่อตามสมุดบัญชี",
    nameInvalid: "ใช้ได้เฉพาะตัวอักษร ตัวเลข เว้นวรรค และ . , ' & ( ) / - ไม่เกิน 100 ตัว",
    remove: "ลบบัญชีธนาคาร",
    removeTitle: "ลบบัญชีธนาคารนี้?",
    /** In place of removeSheet's first point. */
    removePoint: "คนที่ต้องโอนให้คุณจะไม่เห็นเลขบัญชี ต้องถามคุณเอง",
  },

  /**
   * SUC-87 (designer 12271, security 12297): before a bank account is saved, what the person just typed
   * is read back in full. Only their own unsaved input: nothing here comes from the server.
   */
  confirm: {
    title: "เช็กบัญชีก่อนบันทึก",
    body: "เทียบกับสมุดบัญชีหรือแอปธนาคารทีละตัว ถ้าเลขผิด เงินที่เพื่อนโอนจะเข้าบัญชีอื่น และแอปนี้ดึงคืนให้ไม่ได้",
    ok: "ถูกต้อง บันทึก",
    back: "กลับไปแก้",
    /**
     * Under the read-back when the person removed their account before (designer, PR #286): nothing is
     * in use, and this one still waits. In place of changeSheet's first point, which names an old account.
     */
    waitsAfterRemove: "บัญชีนี้จะเริ่มใช้ใน {hours} ชั่วโมง ระหว่างนี้คนที่โอนให้คุณยังไม่เห็นบัญชีของคุณ",
  },

  /** The account set now. */
  current: "ตอนนี้รับเงินเข้า",
  change: "เปลี่ยน",
  remove: "ลบพร้อมเพย์",
  newLabel: "บัญชีใหม่",
  cancel: "ยกเลิก",

  /**
   * Changing to a PromptPay (designer 12350). Every replace waits (ADR 0008 §6). `{hours}`: the Personal
   * account's wait (receiving-account-delay.ts). The last point is for a mistyped account: a remove takes
   * effect at once, and the account set after it waits with none shown.
   */
  changeSheet: {
    title: "เปลี่ยนบัญชีส่วนตัวเป็นบัญชีนี้?",
    from: "จาก {masked}",
    to: "เป็น {masked}",
    points: [
      "บัญชีใหม่จะเริ่มใช้ใน {hours} ชั่วโมง ระหว่างนี้คนที่โอนให้คุณยังเห็นบัญชีเดิม",
      "หลังจากนั้น คนที่ยังไม่ได้โอนให้คุณจะเห็น QR ของบัญชีใหม่",
      "เงินที่คุณกดรับแล้วไม่เปลี่ยน",
      "ถ้าบัญชีเดิมผิด กดยกเลิก ลบบัญชีเดิมก่อน แล้วค่อยใส่บัญชีใหม่ ระหว่างรอคนโอนจะไม่เห็นบัญชีไหนเลย",
    ],
    confirm: "เปลี่ยนบัญชี",
    pending: "กำลังเปลี่ยน…",
  },

  /** Not a delete of money: the normal button style. It can be added again, as a replace: `{hours}` as above. */
  removeSheet: {
    title: "ลบพร้อมเพย์รับเงิน?",
    points: ["คนที่ต้องโอนให้คุณจะไม่เห็น QR ต้องโอนให้คุณเอง", "ใส่ใหม่ได้ แต่ต้องรอ {hours} ชั่วโมงกว่าจะเริ่มใช้"],
    confirm: "ลบพร้อมเพย์",
    pending: "กำลังลบ…",
  },

  /**
   * SUC-87 (designer 12323, ADR 0008 §6): a replaced account waiting, on this screen only, for the person
   * themselves. `{hours}` comes from PERSONAL_ACCOUNT_DELAY_MS; `{when}`: the day and Bangkok time. The
   * cancel sheet and its toasts are the Trip account's (receivingAccount.pending).
   */
  wait: {
    title: "บัญชีใหม่จะเริ่มใช้ใน {hours} ชั่วโมง",
    starts: "บัญชีใหม่ {newMasked} จะเริ่มใช้ {when} ระหว่างนี้คนที่โอนให้คุณยังเห็นบัญชีเดิม {oldMasked}",
    /** Nothing is in use meanwhile (the old one was removed first). */
    startsNoOld: "บัญชีใหม่ {newMasked} จะเริ่มใช้ {when}",
    why: "ทุกครั้งที่เปลี่ยนบัญชีต้องรอ {hours} ชั่วโมง ถ้าคุณไม่ได้ขอเปลี่ยน กดยกเลิก",
    cancel: "ยกเลิกการเปลี่ยน",
  },

  /** The way in: on Members (S16), the Settlement and the website Account (S18). */
  /**
   * SUC-86 (designer 12326, 12329). `{account}`: the method and the masked account. The second half says
   * who pays into it, so nobody takes it for the Trip account: it may wrap, and is never cut.
   */
  row: {
    title: "บัญชีส่วนตัวของฉัน",
    set: "{account} · เพื่อนโอนคืนให้คุณเข้าบัญชีนี้ ทุกทริป",
    none: "ยังไม่ได้ใส่ · ใส่ไว้ เพื่อนที่โอนคืนให้คุณจะสแกนจ่ายได้",
    /** SUC-95 (designer 7455160405): a change waits. `{newMasked}`: the new account, last 4 only. `{when}`: day and time. */
    waiting: "บัญชีใหม่ {newMasked} จะเริ่มใช้ {when} · กดเพื่อดูหรือยกเลิก",
    waitingPill: "รอเปลี่ยนบัญชี",
  },

  /**
   * SUC-95 (designer 7455160405): the Trip home, to the person whose Personal account change waits, and
   * nobody else. No account digits (it gets screenshotted into the group); `{when}` is the day and time.
   */
  homeWaiting: {
    title: "คุณขอเปลี่ยนบัญชีส่วนตัว",
    body: "บัญชีใหม่จะเริ่มใช้ {when} ถ้าไม่ได้ขอเปลี่ยน กดยกเลิกก่อนเวลานั้น",
    action: "ดูหรือยกเลิก",
  },

  /** Either Receiving method (SUC-87). */
  toast: {
    saved: "บันทึกบัญชีส่วนตัวแล้ว",
    changed: "เปลี่ยนบัญชีส่วนตัวแล้ว",
    removed: "ลบบัญชีส่วนตัวแล้ว",
    /** SUC-87: a replace, which always waits (ADR 0008 §6). {hours} comes from PERSONAL_ACCOUNT_DELAY_MS. */
    waiting: "บัญชีใหม่จะเริ่มใช้ใน {hours} ชั่วโมง",
  },

  invalid: "ใช้เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก ที่ผูกพร้อมเพย์",
  same: "เป็นบัญชีเดิม ใส่บัญชีใหม่ที่จะใช้แทน",
  failed: "บันทึกไม่สำเร็จ ลองอีกครั้ง",
} as const;
