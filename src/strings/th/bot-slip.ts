// The bot's replies to a Slip sent in LINE (SUC-17), from docs/design/bot-replies-v1.html entry D.
// Wording follows the in-app Slip screens (slip.ts, SUC-12). ADR 0001: the bot only says what the
// Slip's QR can show (that it was not used before); it never says the amount or account matches.
// Group replies carry no amounts. Replies to someone the bot can't place in the Trip stay generic:
// no Trip name, no Member names, no amounts (dev-lead rule, 5 Dec 2026).
export const botSlip = {
  brand: "ทริปป่วน",
  kicker: "ทริปป่วน · {name}",
  /** Used when the bot can't tell whose Money holder it is. */
  holder: "คนถือเงิน",
  /** The keyword quick reply: sends "สถานะ" (SUC-18 answers it). */
  status: "สถานะ",
  openInApp: "เปิดในแอป",
  openApp: "เปิดแอป",
  signIn: "เข้าสู่ระบบ",
  noResend: "ไม่ต้องส่งซ้ำ",

  // 1. Received: the Slip is with the Money holder
  received: {
    alt: "ส่งสลิปให้{holder}แล้ว · {collection} ต้องจ่าย {amount} · รอ{holder}ตรวจ ดูผลได้ในแอป หรือพิมพ์ “สถานะ” ไม่ต้องส่งซ้ำ",
    title: "ส่งสลิปให้{holder}แล้ว",
    pill: "รอ{holder}ตรวจ",
    kvCollection: "รอบ",
    kvOwed: "ต้องจ่าย",
    body: "{holder}จะเช็กเงินเข้าบัญชีแล้วกดยืนยัน ดูผลได้ในแอป หรือพิมพ์ “สถานะ”",
    unchecked: "อ่าน QR ในสลิปไม่ได้ {holder}จะเห็นว่าสลิปนี้ยังเช็กไม่ได้ว่าเคยใช้หรือยัง",
  },
  receivedGroup: {
    alt: "ส่งสลิปให้คนถือเงินแล้ว · {collection} · รอคนถือเงินตรวจ ไม่ต้องส่งซ้ำ",
    title: "ส่งสลิปให้คนถือเงินแล้ว",
    body: "รอคนถือเงินตรวจ ไม่ต้องส่งซ้ำ ดูผลได้ในแอป",
  },

  // 2. Which Collection (1:1 only; the group gets a pointer to the app)
  pick: {
    alt: "สลิปนี้จ่ายรอบไหน · {choices} · เลือกรอบ แล้วบอทจะส่งให้คนถือเงินตรวจ",
    title: "สลิปนี้จ่ายรอบไหน",
    lead: "ยังต้องจ่ายอยู่ {count} รอบ เลือกรอบที่สลิปนี้จ่าย แล้วบอทจะส่งให้คนถือเงินตรวจ",
    due: "ภายใน {date}",
    /** A quick reply label, at most 20 characters. */
    choice: "รอบที่\u00a0{number} · {amount}",
    choiceShort: "รอบที่\u00a0{number}",
    /** What the chat shows as the Member's answer. */
    picked: "สลิปนี้จ่ายรอบที่\u00a0{number}",
  },
  pickGroup: {
    alt: "ได้รับสลิปแล้ว เลือกว่าจ่ายรอบไหน: {choices}",
    title: "ได้รับสลิปแล้ว เลือกว่าจ่ายรอบไหน",
    body: "คนส่งสลิปกดเลือกรอบ แล้วคนถือเงินจะตรวจให้",
    /** When two labels would read the same: "รอบที่ 1 · 15 ม.ค.". */
    choiceDue: "{label} · {date}",
    button: "เลือกในแอป",
  },

  // The Member owes no open Collection: still queued; once confirmed it counts toward their Balance.
  noOpenCollection: {
    alt: "ตอนนี้ไม่มีรอบที่ต้องจ่าย ส่งให้{holder}ดูแล้ว · ถ้า{holder}ยืนยัน จะนับรวมใน “ยอดของฉัน” ไม่ต้องส่งซ้ำ",
    title: "ตอนนี้ไม่มีรอบที่ต้องจ่าย ส่งให้{holder}ดูแล้ว",
    body: "ถ้า{holder}ยืนยัน เงินนี้จะนับรวมใน “ยอดของฉัน” ดูผลได้ในแอป หรือพิมพ์ “สถานะ”",
  },
  // Group replies (SUC-77) name nobody: the sender is "คนส่งสลิป" and the Money holder "คนถือเงิน".
  noOpenCollectionGroup: {
    alt: "ส่งสลิปให้คนถือเงินแล้ว · ตอนนี้ไม่มีรอบที่ต้องจ่าย คนถือเงินจะดูเอง",
    title: "ส่งสลิปให้คนถือเงินแล้ว",
    body: "ตอนนี้ไม่มีรอบที่ต้องจ่าย คนถือเงินจะดูเอง ไม่ต้องส่งซ้ำ",
  },

  // 3. QR unreadable (1:1 only; in a group an unreadable image is ignored)
  unreadable: {
    alt: "อ่าน QR ในสลิปไม่ได้ · ส่งรูปสลิปใหม่ให้เห็น QR ชัดๆ หรือส่งให้{holder}ดูเอง",
    title: "อ่าน QR ในสลิปไม่ได้",
    body: "ลองส่งรูปสลิปใหม่ ให้เห็น QR ชัดๆ ทั้งอัน",
    anyway: "หรือส่งให้{holder}ดูเองก็ได้ แต่บอทจะเช็กไม่ได้ว่าสลิปนี้เคยใช้แล้วหรือยัง",
    pickAgain: "เลือกรูปใหม่",
    retake: "ถ่ายใหม่",
    sendAnyway: "ส่งให้{holder}ดูเอง",
  },

  // 4. Already used. The group hears "ส่งไปแล้ว", never "ใช้ซ้ำ"; another Trip is never named.
  used: {
    alt: "สลิปนี้ใช้ไปแล้วเมื่อ {date} ({collection}) ใช้ซ้ำไม่ได้",
    altElsewhere: "สลิปนี้ใช้ไปแล้วกับทริปอื่น ใช้ซ้ำไม่ได้",
    title: "สลิปนี้ใช้ไปแล้ว",
    kvWhen: "ใช้เมื่อ",
    kvFor: "ใช้กับ",
    elsewhere: "ทริปอื่น",
    body: "ใช้ซ้ำไม่ได้ ถ้าโอนเพิ่มอีกครั้ง ส่งสลิปของการโอนครั้งนั้นได้เลย",
  },
  usedGroup: {
    alt: "สลิปนี้ส่งไปแล้วเมื่อ {date} ({collection}) ไม่ต้องส่งซ้ำ",
    altElsewhere: "สลิปนี้ใช้ไปแล้ว ส่งซ้ำไม่ได้",
    title: "สลิปนี้ส่งไปแล้ว",
    titleElsewhere: "สลิปนี้ใช้ไปแล้ว",
    kvWhen: "ส่งเมื่อ",
    body: "ไม่ต้องส่งซ้ำ ถ้าโอนเพิ่มอีกครั้ง ส่งสลิปของการโอนครั้งนั้นได้เลย",
  },

  // 5. The bot can't place the sender. Generic: no Trip, no names, no amounts.
  /** Unlinked group: any Slip or keyword (สถานะ, กองกลาง, ยอดของฉัน), so the wording is not Slip-only. */
  notLinked: {
    alt: "กลุ่มนี้ยังไม่ได้ผูกกับทริป บอทเลยยังตอบในกลุ่มนี้ไม่ได้ ส่งสลิปหรือดูสถานะในแอปแทนได้ หรือให้คนสร้างทริปผูกกลุ่มก่อน",
    title: "กลุ่มนี้ยังไม่ได้ผูกกับทริป",
    body: "บอทเลยยังไม่รู้ว่ากลุ่มนี้เป็นของทริปไหน ส่งสลิปหรือดูสถานะในแอปแทนได้",
    /** Followed by bot.join.step1 and step2, so the steps read the same as the in-app link flow. */
    howTo: "ผูกกลุ่มนี้กับทริปก่อน บอทถึงจะรับสลิปและตอบเรื่องเงินในกลุ่มได้",
    step: "{number}. {text}",
  },
  queuedUnknown: {
    alt: "ได้สลิปแล้ว ส่งให้คนถือเงินดูแล้ว · บอทยังไม่รู้ว่าเป็นของใคร เข้าสู่ระบบครั้งเดียว ใบต่อไปบอทจะรู้เอง",
    title: "ได้สลิปแล้ว ส่งให้คนถือเงินดูแล้ว",
    pill: "ไม่รู้ว่าเป็นของใคร",
    body: "บอทยังไม่รู้จักคนส่ง คนถือเงินจะดูเองว่าเป็นของใคร",
    next: "เข้าสู่ระบบครั้งเดียว ใบต่อไปบอทจะรู้เอง",
  },
  signInFirst: {
    alt: "บอทยังไม่รู้ว่าเป็นใคร เข้าสู่ระบบครั้งเดียว แล้วส่งสลิปนี้อีกครั้ง",
    title: "เข้าสู่ระบบก่อนส่งสลิป",
    body: "บอทยังไม่รู้ว่าเป็นใคร เลยยังส่งสลิปนี้ให้คนถือเงินไม่ได้",
    next: "เข้าสู่ระบบด้วย LINE ครั้งเดียว แล้วส่งสลิปนี้อีกครั้ง",
  },
  queuedNotMember: {
    alt: "ได้สลิปแล้ว ส่งให้คนถือเงินดูแล้ว · บัญชี LINE นี้ยังไม่ได้อยู่ในทริปนี้ คนถือเงินจะดูเองว่าเป็นของใคร",
    title: "ได้สลิปแล้ว ส่งให้คนถือเงินดูแล้ว",
    pill: "ยังไม่ได้อยู่ในทริปนี้",
    body: "บัญชี LINE นี้ยังไม่ได้อยู่ในทริปนี้ คนถือเงินจะดูเองว่าเป็นของใคร",
    next: "ถ้าจะเข้าร่วมทริป ขอลิงก์เชิญจากคนสร้างทริป",
  },
  noTrip: {
    alt: "บัญชี LINE นี้ยังไม่ได้อยู่ในทริปไหน บอทเลยยังส่งสลิปให้ใครไม่ได้ ขอลิงก์เชิญจากคนสร้างทริปก่อน",
    title: "ยังไม่ได้อยู่ในทริปไหน",
    body: "บอทเลยยังไม่รู้ว่าจะส่งสลิปนี้ให้ใคร",
    next: "ขอลิงก์เชิญจากคนสร้างทริป เข้าร่วมทริปแล้วส่งสลิปนี้อีกครั้ง",
  },
  // Refusals, as plain text. too_big and already_waiting reuse the app's slip.issues wording; these two
  // read wrong in a chat (designer, #77).
  refusal: {
    notImage: "เปิดไฟล์นี้เป็นรูปไม่ได้ ส่งรูปสลิปมาใหม่อีกครั้ง",
    holderChanging: "กำลังเปลี่ยนคนถือเงิน รอคนถือเงินคนใหม่ตอบรับก่อน แล้วค่อยส่งสลิปมาอีกครั้ง",
    /** SUC-56 M4: the Settlement has started, so its transfers are paid instead of sending Slips. */
    settling: "ตอนนี้กำลังเคลียร์เงินอยู่ ไม่ต้องส่งสลิปแล้ว โอนตามรายการในหน้าเคลียร์เงินในแอปได้เลย",
  },
};
