// The account page (S18, SUC-54, PDPA): the signed-in person's profile from LINE, their language, their
// PromptPay, a download of their own data, and deleting their account. Deleting never changes anyone's
// money: in every Trip the person becomes a Left member under a neutral name, their LINE ID, picture
// and PromptPay go, and the records the others rely on stay. A Trip creator or Money holder of a Trip
// that isn't Closed is told what to do first. Calm words: it's their right, not an alarm.
import { DELETE_PHRASES } from "../delete-phrases";

export const account = {
  title: "บัญชี",

  profile: {
    /** Under the LINE display name. */
    sub: "เข้าสู่ระบบด้วย LINE",
    note: "แก้ชื่อหรือรูปได้ในแอป LINE",
  },

  language: "ภาษา",

  /** The section over the My PromptPay row (the row's title is myPromptPay.row.title). */
  settlement: "เคลียร์เงิน",
  promptPaySub: "ใช้รับเงินตอนเคลียร์เงิน ในทุกทริปของคุณ",

  /** The section and row sub for /account/claude (SUC-29). The row's title is claudeConnection.settings.title. */
  claude: {
    title: "แอป AI",
    sub: "ดูหรือยกเลิกแอป AI ที่เชื่อมไว้",
  },

  data: {
    title: "ข้อมูลของฉัน",
    lead: "ไฟล์ JSON ไฟล์เดียว มีโปรไฟล์ของคุณ ทริปที่คุณอยู่ และรายการที่คุณบันทึก",
    download: "ดาวน์โหลดข้อมูลของฉัน",
    /** SUC-94, inside LINE only, above the button from the start: what the file holds, before the share sheet opens. */
    shareWarning: "ไฟล์นี้มีรหัสบัญชี LINE และเลขบัญชีรับเงินของคุณแบบเต็ม บันทึกเก็บไว้ในเครื่อง อย่าส่งเข้าแชต",
    // SUC-81, inside LINE only: its browser saves no file, so the file goes to the phone's share sheet.
    preparing: "กำลังเตรียมไฟล์…",
    /** The share sheet didn't open by itself (or was closed): the file is kept for the next press. */
    ready: "ไฟล์พร้อมแล้ว กดดาวน์โหลดอีกครั้งเพื่อบันทึก",
    failed: "ดาวน์โหลดไม่สำเร็จ ลองอีกครั้ง",
    /** This phone can't hand a file to the share sheet from LINE: why, and what to do. */
    lineCantSave: "LINE บันทึกไฟล์นี้ไม่ได้ เปิดหน้านี้ในเบราว์เซอร์ของเครื่อง เข้าสู่ระบบ แล้วกดดาวน์โหลดอีกครั้ง",
    openInBrowser: "เปิดในเบราว์เซอร์",
  },

  /** The quiet way in, at the foot of the page. The danger style waits for the confirm. */
  deleteLink: "ลบบัญชี",
  deleteHelp: "ลบชื่อ รูป และพร้อมเพย์ของคุณออกจากทริปป่วน เงินในทริปยังอยู่ครบ",

  /**
   * The name a deleted person shows under, in every Trip they were in (Members, Pool log, Settlement,
   * Change history). Dev uses this in place of their name.
   */
  formerMember: "อดีตสมาชิก",

  /** A Trip that isn't Closed still needs this person: what to do first, per Trip. */
  blocked: {
    title: "ยังลบบัญชีไม่ได้",
    lead: "ทริปที่ยังไม่ปิดต้องมีคนสร้างทริปและคนถือเงินอยู่ จัดการทริปเหล่านี้ก่อน แล้วกลับมาลบบัญชีได้",
    /** Who they are in the Trip, before "·" and what to do. */
    role: {
      creator: "คุณเป็นคนสร้างทริป",
      holder: "คุณเป็นคนถือเงิน",
      both: "คุณเป็นคนสร้างทริปและคนถือเงิน",
    },
    /**
     * What to do first, chosen by the server for each Trip. There is always a way: the Trip creator can
     * always delete the Trip (no handover of the Trip creator exists), and only the Trip creator closes,
     * brings back or deletes a Trip or changes its Money holder.
     */
    todo: {
      /** Trip creator, Settling phase. */
      close: "ปิดทริป หรือลบทริปทิ้ง",
      /** Trip creator, before the Settling phase: a Trip closes only then. */
      closeLater: "ปิดทริปได้ตอนเคลียร์เงิน หรือลบทริปทิ้งเลย",
      /** Trip creator, archived Trip. */
      unarchive: "เอาทริปกลับมาแล้วปิดทริป หรือลบทริปทิ้ง",
      /** Money holder, before any money moved: the holder can still change. */
      handOver: "ให้คนสร้างทริปเปลี่ยนคนถือเงิน หรือปิดหรือลบทริป",
      /** Money holder once money moved, or the Trip is archived. */
      askCreator: "ให้คนสร้างทริปปิดหรือลบทริป",
    },
    /** Not ปิด: it would read as "close the Trip". */
    ok: "ตกลง",
  },

  confirm: {
    title: "ลบบัญชีถาวร?",
    lead: "ลบแล้วเอากลับมาไม่ได้ สิ่งที่จะเกิดขึ้น:",
    money: "เงินและรายการในทุกทริปยังอยู่ครบ ยอดของสมาชิกคนอื่นไม่เปลี่ยน",
    left: "คุณจะเป็นสมาชิกที่ออกจากทริปแล้วในทุกทริป ชื่อของคุณจะแสดงเป็น “{name}”",
    removed: "ไอดี LINE รูปโปรไฟล์ และพร้อมเพย์ของคุณจะถูกลบ",
    signOut: "คุณจะออกจากระบบทันที",
    keepFirst: "อยากเก็บข้อมูลไว้ กดยกเลิก แล้วดาวน์โหลดข้อมูลของฉันก่อน",
    /** Typed to confirm. Either language's phrase is accepted (matchesDeletePhrase). */
    phrase: DELETE_PHRASES.th,
    /** The quotes are part of the label; the phrase is typed without them. */
    field: "พิมพ์ “{phrase}” เพื่อยืนยัน",
    fieldHelp: "ปุ่มลบจะกดได้เมื่อพิมพ์ตรงกัน",
    mismatch: "ยังพิมพ์ไม่ตรง",
    submit: "ลบบัญชีถาวร",
    pending: "กำลังลบ…",
    cancel: "ยกเลิก",
    failed: "ลบบัญชีไม่สำเร็จ ลองอีกครั้ง",
    /** The server found a blocking Trip after the sheet opened. */
    blockedLate: "ระหว่างที่เปิดหน้านี้ มีทริปที่ยังต้องมีคุณอยู่ บัญชีของคุณยังไม่ถูกลบ โหลดข้อมูลล่าสุดเพื่อดูว่าต้องทำอะไรก่อน",
    /** The button under it: loads the sheet's list of blocking Trips. */
    blockedLateAction: "โหลดข้อมูลล่าสุด",
  },

  /** After the delete: signed out, the whole screen. */
  deleted: {
    title: "ลบบัญชีแล้ว",
    body: "ทริปที่คุณเคยอยู่ยังเก็บรายการเงินไว้ให้สมาชิกคนอื่น",
    action: "ไปหน้าเข้าสู่ระบบ",
  },
} as const;
