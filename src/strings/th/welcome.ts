// The landing page, /welcome (launch plan, Dec 2026): what a signed-out visitor outside LINE sees first.
// Same words for everyone, no Trip data. The add-friend button and its QR show only when
// LINE_ADD_FRIEND_URL is set; without it the page offers sign-in only.
export const welcome = {
  pageTitle: "เงินกองกลางทริป จบในกลุ่ม LINE",
  description: "เก็บเงินก่อนเที่ยว จดรายจ่ายระหว่างทาง เคลียร์เงินตอนจบ ในกลุ่ม LINE ของแก๊งคุณ",
  heading: "เงินกองกลางทริป จบในกลุ่ม LINE",
  lead: "เก็บเงินก่อนเที่ยว จดรายจ่ายระหว่างทาง เคลียร์เงินตอนจบ ทุกคนเห็นตัวเลขเดียวกัน",
  addFriend: "เพิ่มเพื่อนใน LINE",
  signIn: "เข้าสู่ระบบด้วย LINE",
  haveTrip: "มีทริปอยู่แล้ว เข้าสู่ระบบ",
  qrLabel: "อยู่บนคอม สแกน QR นี้ด้วยมือถือเพื่อเพิ่มเพื่อนใน LINE",
  qrAlt: "QR เพิ่มเพื่อนบอททริปป่วนใน LINE",

  pointsTitle: "ทำไมแก๊งเพื่อนใช้ทริปป่วน",
  points: [
    { title: "ไม่ต้องโหลดแอปเพิ่ม", body: "เปิดจากแชท LINE ของกลุ่มได้เลย เพื่อนกดลิงก์เชิญแล้วเข้าร่วมทริปได้ทันที" },
    { title: "สลิปไม่หายในแชท", body: "ส่งสลิปในแอป เราอ่าน QR และเช็กว่าสลิปไม่เคยใช้มาก่อน แล้วคนถือเงินกดยืนยัน" },
    { title: "ทุกคนเห็นกองกลาง", body: "เงินเข้าเท่าไหร่ จ่ายอะไรไป เหลือเท่าไหร่ ดูได้ในบันทึกกองกลาง" },
  ],

  stepsTitle: "เริ่มใน 3 ขั้น",
  stepAddFriend: "เพิ่มบอททริปป่วนเป็นเพื่อนใน LINE",
  stepSignIn: "เข้าสู่ระบบด้วย LINE",
  steps: ["สร้างทริป แล้วส่งลิงก์เชิญเข้ากลุ่ม LINE", "เพิ่มรอบเก็บเงิน ทุกคนโอนแล้วส่งสลิป"],

  moneyNote: "ทริปป่วนช่วยจดเงิน ไม่ได้ถือเงินแทนใคร ทุกคนโอนตรงเข้าบัญชีคนถือเงินของทริป",
  privacyLink: "ข้อมูลที่เราเก็บและใช้",
};
