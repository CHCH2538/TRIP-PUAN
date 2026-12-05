// LINE bot replies (SUC-16), from docs/design/bot-replies-v1.html (SUC-36): E group link, F sign-in,
// G "app" and unknown message. Group replies never carry money amounts (decided 4 Dec 2026).
export const bot = {
  brand: "ทริปป่วน",
  kicker: "ทริปป่วน · {name}",
  openApp: "เปิดแอป",
  newTrip: "สร้างทริป",
  linkTrip: "ผูกทริป",
  openTrip: "เปิดทริป",
  // The words the bot answers (the whole message). More arrive with SUC-17 (Slips).
  // English and other spellings each one also answers are in src/server/line/webhook.ts.
  // In the design's order (E_linked): กองกลาง, ใครจ่ายแล้ว, ยอดของฉัน, แอป.
  keywords: { pool: "กองกลาง", status: "ใครจ่ายแล้ว", balance: "ยอดของฉัน", app: "แอป" },
  keywordHelp: { pool: "ดูเงินกองกลาง", status: "ใครจ่ายแล้วในรอบที่เปิดอยู่", balance: "ดูยอดของตัวเอง", app: "เปิดทริปในแอป" },
  /** 1:1, before a money reply, when the person is in more than one open Trip. */
  forTrip: "เรื่องนี้เป็นของทริป “{name}” ทริปที่ใกล้ที่สุดจาก {count} ทริปที่คุณอยู่ ทริปอื่นดูในแอป หรือพิมพ์ในกลุ่ม LINE ของทริปนั้น",
  // E: group link
  join: {
    alt: "ทริปป่วนเข้ากลุ่มแล้ว · กดสร้างทริป หรือผูกทริปที่มีอยู่ แล้วพิมพ์ข้อความที่ได้ในกลุ่มนี้",
    title: "ทริปป่วนเข้ากลุ่มแล้ว",
    lead: "ผูกกลุ่มนี้กับทริปก่อน บอทถึงจะช่วยได้",
    // The join message's three steps fit both buttons (SUC-47): a group with no Trip creates one
    // first, then both paths link the same way.
    create: "ยังไม่มีทริป กด สร้างทริป ก่อน",
    link: "คนสร้างทริปกด ผูกทริป เลือกทริป แล้วพิมพ์ข้อความที่ได้ในกลุ่มนี้ เช่น ผูกทริป 730215",
    // The two linking steps on their own, for the Slip reply in a group that is not linked yet: by then
    // the Trip exists.
    step1: "คนสร้างทริปเปิดแอป ที่ ตั้งค่าทริป > ผูกกลุ่ม LINE",
    step2: "พิมพ์ข้อความที่ได้ในกลุ่มนี้ เช่น ผูกทริป 730215",
    step3: "เสร็จ บอทจะเตือนก่อนครบกำหนด รับสลิป และตอบเรื่องกองกลางในกลุ่มนี้",
  },
  linked: {
    alt: "ผูกกลุ่มนี้กับทริป “{name}” แล้ว · พิมพ์ถามได้: {keywords}",
    title: "ผูกกลุ่มนี้กับทริป “{name}” แล้ว",
    lead: "ในกลุ่มนี้ บอทจะ",
    remind: "เตือนก่อนครบกำหนด (ไม่เกิน 2 ครั้ง)",
    slips: "รับสลิปที่ส่งในกลุ่ม แล้วส่งให้คนถือเงินตรวจ",
    answer: "ตอบเมื่อพิมพ์ถาม",
    askTitle: "พิมพ์ถามได้",
    askHint: "กดได้เลย",
  },
  badCode: {
    alt: "รหัสนี้ใช้ไม่ได้ อาจพิมพ์ผิดหรือหมดอายุแล้ว ขอรหัสใหม่ในแอป",
    title: "รหัสนี้ใช้ไม่ได้",
    body: "อาจพิมพ์ผิด หรือหมดอายุแล้ว (รหัสใช้ได้ 10 นาที)",
    next: "ขอรหัสใหม่ในแอป ที่ ตั้งค่าทริป > ผูกกลุ่ม LINE",
  },
  taken: {
    alt: "กลุ่มนี้ผูกกับทริป “{name}” อยู่แล้ว กลุ่มหนึ่งผูกได้ทริปเดียว",
    title: "กลุ่มนี้ผูกกับทริปอื่นอยู่แล้ว",
    body: "ตอนนี้ผูกกับทริป “{name}” กลุ่มหนึ่งผูกได้ทริปเดียว",
    next: "ถ้าจะเปลี่ยน ให้คนสร้างทริป “{name}” เลิกผูกในแอปก่อน",
    // To someone who isn't a Member of that Trip: its name is not theirs to learn (SUC-57 L4).
    unnamed: {
      alt: "กลุ่มนี้ผูกกับทริปอื่นอยู่แล้ว กลุ่มหนึ่งผูกได้ทริปเดียว",
      body: "กลุ่มหนึ่งผูกได้ทริปเดียว",
      next: "ถ้าจะเปลี่ยน ให้คนสร้างทริปนั้นเลิกผูกในแอปก่อน",
    },
  },
  notCreator: {
    alt: "เฉพาะคนสร้างทริปผูกกลุ่มได้ ให้คนสร้างทริป “{name}” พิมพ์รหัสนี้เอง",
    title: "เฉพาะคนสร้างทริปผูกกลุ่มได้",
    body: "ให้คนสร้างทริป “{name}” พิมพ์รหัสนี้ในกลุ่มเอง",
    minutesLeft: "รหัสยังใช้ได้อีก {minutes} นาที",
  },
  // F: sign-in
  signIn: {
    alt: "เข้าสู่ระบบครั้งเดียว แล้วบอทจะรู้ว่าเป็นใคร",
    title: "เข้าสู่ระบบครั้งเดียว",
    body: "เข้าสู่ระบบด้วย LINE ครั้งเดียว แล้วบอทจะรู้ว่าเป็นใคร",
    next: "ครั้งหน้าพิมพ์ถามได้เลย",
    button: "เข้าสู่ระบบ",
  },
  // G: app and unknown message
  app: {
    alt: "เปิดทริป “{name}” ในแอป ({dates} · {count} คน)",
    title: "เปิดทริปในแอป",
    dates: "วันที่",
    members: "สมาชิก",
    memberCount: "{count} คน",
    moneyHolder: "คนถือเงิน",
  },
  trips: {
    alt: "ทริปของฉัน {count} ทริป: {names}",
    altNone: "ทริปของฉัน: ยังไม่มีทริป",
    title: "ทริปของฉัน",
    none: "ยังไม่มีทริป สร้างทริปหรือกดลิงก์เชิญจากเพื่อนในแอป",
    all: "ดูทริปทั้งหมด",
  },
  unknown: {
    alt: "บอทตอบได้แค่คำเหล่านี้: {keywords}",
    title: "พิมพ์คำเหล่านี้ได้เลย",
    hint: "บอทตอบได้แค่นี้ กดคำที่ต้องการได้เลย",
  },
  // SUC-49: the help card, when someone types the help word. No money amount, no Member's name.
  help: {
    /** The word we tell people about. The webhook also takes a few others (ช่วยด้วย, เมนู, help…). */
    word: "ทริปป่วน",
    /** One line on the welcome and linked cards. */
    tell: "พิมพ์ ทริปป่วน เมื่อไหร่ก็ได้ เพื่อดูว่าบอททำอะไรได้",
    alt: "ทริปป่วนตอบคำเหล่านี้: {keywords} · ส่งรูปสลิปแล้วบอทส่งให้คนถือเงินตรวจ",
    title: "ทริปป่วนช่วยอะไรได้",
    hint: "พิมพ์คำเหล่านี้ หรือกดได้เลย",
    /** ยอดของฉัน in a group: the figures come only in the 1:1 chat. */
    balanceGroup: "ตอบในแชตส่วนตัวกับบอท",
    balanceChat: "ดูยอดของตัวเอง ตอบในแชตนี้",
    slipGroup: "ส่งรูปสลิปในกลุ่มนี้ บอทส่งให้คนถือเงินตรวจ",
    slipChat: "ส่งรูปสลิปในแชตนี้ บอทส่งให้คนถือเงินตรวจ",
  },
  // SUC-69: the first message in the 1:1 chat, on follow (added as a friend, or unblocked). The middle
  // line is help.slipChat. No Trip name, Member name or amount: the person may not be a Member yet.
  follow: {
    alt: "ทริปป่วน: ดูยอด ส่งสลิป หรือเปิดแอป · พิมพ์ ทริปป่วน เพื่อดูคำที่บอทตอบ",
    title: "บอททริปป่วนช่วยเรื่องเงินในทริป",
    balance: "พิมพ์ ยอดของฉัน ดูยอดของตัวเอง",
    app: "สร้างทริปหรือดูทริปทั้งหมดในแอป",
  },
};
