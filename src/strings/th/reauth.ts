// A fresh LINE sign-in before a risky step (SUC-48, SUC-54, SUC-62): the receiving account, my own
// PromptPay, accepting Money holder, deleting my account. Copy: designer, SUC-62 comment 12208.
export const reauth = {
  title: "ยืนยันว่าเป็นคุณก่อน",
  /** Why, per step. One short line each. */
  reason: {
    promptpay: "สมาชิกทุกคนโอนเงินเข้าบัญชีนี้ เลยต้องยืนยันด้วย LINE ก่อนเปลี่ยน",
    /** /account/promptpay: the person's own Personal account, paid into at the Settlement (SUC-87: every set, the first too). */
    myPromptPay: "เพื่อนโอนเงินเข้าบัญชีนี้ตอนเคลียร์เงิน เลยต้องยืนยันด้วย LINE ก่อนใส่หรือเปลี่ยน",
    acceptHolder: "คนถือเงินรับเงินของทุกคนเข้าพร้อมเพย์ของตัวเอง เลยต้องยืนยันด้วย LINE ก่อนตอบรับ",
    deleteAccount: "ลบบัญชีแล้วย้อนกลับไม่ได้ เลยต้องยืนยันด้วย LINE ก่อน",
  },
  /** One tap (a phone's first try): no email or password is mentioned. */
  how: "LINE จะเปิดขึ้นมาแล้วพากลับมาที่หน้านี้เอง ไม่ต้องพิมพ์อะไร",
  button: "ยืนยันด้วย LINE",
  busy: "กำลังไปที่ LINE…",
  comeBack: "เสร็จแล้วจะกลับมาที่หน้านี้",
  cancel: "ยกเลิก",
  /** Back from LINE without a sign-in: they backed out (information), or LINE failed (an error). */
  cancelled: { title: "ยังไม่ได้ยืนยัน", body: "กดปุ่มด้านล่างเพื่อเข้าสู่ระบบอีกครั้ง" },
  failed: { title: "ยังไม่ได้ยืนยัน", body: "เข้าสู่ระบบ LINE ไม่สำเร็จ ลองอีกครั้ง" },
  /** On a phone, after the one-tap try came back unproven: the password route. */
  fallback: {
    title: "LINE ยังยืนยันเองไม่ได้",
    body: "ขั้นต่อไปต้องเข้าสู่ระบบ LINE อีกครั้ง",
    asks: "LINE จะขออีเมลและรหัสผ่านของบัญชี LINE",
    where: "ยังไม่เคยตั้ง? ตั้งได้ในแอป LINE: หน้าหลัก › ตั้งค่า › บัญชี",
    button: "เข้าสู่ระบบ LINE ด้วยรหัสผ่าน",
    noPassword: "ไม่มีรหัสผ่าน LINE",
    noPasswordHint: "ใช้ LINE ด้วยเบอร์โทรอย่างเดียว อาจยังไม่มีรหัสผ่าน",
    /** The "no LINE password" sheet. */
    sheet: {
      title: "ตั้งรหัสผ่าน LINE ก่อน",
      steps: [
        "เปิดแอป LINE แตะ หน้าหลัก แล้วแตะ ตั้งค่า (รูปเฟือง)",
        "แตะ บัญชี แล้วตั้ง อีเมล และ รหัสผ่าน",
        "LINE จะส่งรหัสยืนยันไปที่อีเมล ใส่รหัสนั้นให้เสร็จ",
        "กลับมาที่หน้านี้ แล้วกด “เข้าสู่ระบบ LINE ด้วยรหัสผ่าน”",
      ],
      computer: "มีคอมพิวเตอร์? เปิดทริปป่วนในคอมพิวเตอร์ แล้วสแกน QR ด้วย LINE ในโทรศัพท์แทนได้ ไม่ต้องใช้รหัสผ่าน",
      later: "ไว้ทีหลัง",
    },
  },
  /** On a computer, always (display only): LINE's screen leads with the QR code. */
  desktop: {
    qr: "LINE จะแสดง QR ให้สแกนด้วยแอป LINE ในโทรศัพท์",
    qrHow: "ถ้าเห็นช่องอีเมลก่อน กดลิงก์เข้าสู่ระบบด้วย QR ใต้ช่องนั้น",
    button: "เข้าสู่ระบบด้วย LINE",
    orPassword: "หรือใส่อีเมลและรหัสผ่าน LINE ในหน้านั้นก็ได้",
  },
  /** Under the no-password sheet and the desktop panel (confirmed by security). */
  safety: "ใส่อีเมลและรหัสผ่านที่หน้าของ LINE เท่านั้น (access.line.me) ทริปป่วนไม่เห็นและไม่เก็บ",
  /** Back from LINE, signed in: the banner over the form. */
  done: {
    promptpay: "ยืนยันแล้ว เปลี่ยนได้ภายใน 10 นาที",
    myPromptPay: "ยืนยันแล้ว เปลี่ยนได้ภายใน 10 นาที",
    deleteAccount: "ยืนยันแล้ว ลบบัญชีได้ภายใน 10 นาที",
  },
} as const;
