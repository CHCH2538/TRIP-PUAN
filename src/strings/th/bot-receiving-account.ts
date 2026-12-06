// SUC-62: the bot's notices when a Trip's receiving account changes, when a new Money holder accepts,
// and when someone changes their own PromptPay. Copy: designer-lead, Jira SUC-62 comment 12208 §5.
// SUC-87 (ADR 0008): `ownAccount`, when someone replaces their own Personal account with a bank account
// or while the new one waits. A bank account is named by the bank's short name and its last 4 digits.
// Builders: src/server/line/receiving-account-notices.ts. Rules (security 12188): at most the last 4
// digits of an account, never in a group; never an account owner's name, a QR, an amount or a payment
// prompt; the button only opens the app (no cancel link, no code).
export const botReceivingAccount = {
  /** The one button: opens the Trip (or My PromptPay) in the app. */
  open: "เปิดในแอป",
  /** A change that waits 12 hours. */
  waiting: {
    title: "{name}ขอเปลี่ยนบัญชีรับเงินของทริป “{trip}”",
    titleYou: "คุณขอเปลี่ยนบัญชีรับเงินของทริป “{trip}”",
    body: "บัญชีใหม่ลงท้าย {last4} จะเริ่มใช้ {when} ระหว่างนี้ยังใช้บัญชีเดิมลงท้าย {oldLast4}",
    next: "ถ้าไม่ได้ขอเปลี่ยน เปิดแอปแล้วกดยกเลิกก่อน {when}",
    nextYou: "ถ้าไม่ใช่คุณ เปิดแอปแล้วกดยกเลิกก่อน {when}",
    /** The linked group: no digits of any account, and the role word, never the Money holder's name (SUC-77). */
    group: "คนถือเงินขอเปลี่ยนบัญชีรับเงินของทริป เริ่มใช้ {when} ก่อนโอนให้ดูบัญชีในแอปทุกครั้ง",
  },
  /** A change with no wait (nothing paid yet). */
  changed: {
    title: "{name}เปลี่ยนบัญชีรับเงินของทริป “{trip}” แล้ว",
    body: "ตอนนี้ใช้บัญชีลงท้าย {last4}",
    next: "ถ้าไม่ได้เปลี่ยนเอง เปิดแอปแล้วเปลี่ยนกลับ",
    group: "คนถือเงินเปลี่ยนบัญชีรับเงินของทริปแล้ว ก่อนโอนให้ดูบัญชีในแอปทุกครั้ง",
  },
  /** A new Money holder accepted: the same notice, with no wait. */
  accepted: {
    group: "ทริปนี้มีคนถือเงินคนใหม่แล้ว ก่อนโอนให้ดูบัญชีในแอปทุกครั้ง",
    title: "{name}ตอบรับเป็นคนถือเงินแล้ว",
    titleYou: "คุณเป็นคนถือเงินของทริป “{trip}” แล้ว",
    body: "เงินของทริปจะโอนเข้าพร้อมเพย์ลงท้าย {last4}",
    next: "ถ้าดูไม่ถูก ขอให้คนอื่นเป็นคนถือเงินแทนได้ในแอป ตราบที่ยังไม่มีใครจ่าย",
  },
  /** Someone changed their own PromptPay (not the first save): to them only. */
  ownPromptPay: {
    title: "เปลี่ยนพร้อมเพย์ของคุณแล้ว",
    body: "ตอนนี้ใช้พร้อมเพย์ลงท้าย {last4}",
    next: "ถ้าไม่ได้เปลี่ยนเอง เปิดแอปแล้วเปลี่ยนกลับ",
  },
  /** SUC-87: someone replaced their own Personal account (not the first save): to them only. */
  ownAccount: {
    /** How a notice names an account: never more than this. */
    promptPay: "พร้อมเพย์ลงท้าย {last4}",
    bank: "{bank} ลงท้าย {last4}",
    /** The new one waits: every replace does (ADR 0008 §6). */
    waiting: {
      title: "คุณขอเปลี่ยนบัญชีส่วนตัว",
      body: "บัญชีใหม่ {account} จะเริ่มใช้ {when} ระหว่างนี้คนที่โอนให้คุณยังไม่เห็นบัญชีใหม่",
      next: "ถ้าไม่ใช่คุณ เปิดแอปแล้วกดยกเลิกก่อน {when}",
    },
    // SUC-96: placeholders until the designer writes the copy. No account named, no digits.
    cancelled: {
      // TODO(designer): title, body and next for "a waiting change to your Personal account was cancelled".
      title: "TODO(designer) th: cancelled title",
      body: "TODO(designer) th: cancelled body",
      next: "TODO(designer) th: cancelled next",
    },
    removed: {
      // TODO(designer): title, body and next for "your Personal account was removed".
      title: "TODO(designer) th: removed title",
      body: "TODO(designer) th: removed body",
      next: "TODO(designer) th: removed next",
    },
    /** In use at once, and it is a bank account (a PromptPay ID keeps `ownPromptPay`). */
    changed: {
      title: "เปลี่ยนบัญชีส่วนตัวของคุณแล้ว",
      body: "ตอนนี้ใช้{account}",
    },
  },
} as const;
