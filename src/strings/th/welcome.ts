// The landing page, /welcome (launch plan, Dec 2026): what a signed-out visitor outside LINE sees first.
// Same words for everyone, no Trip data. The add-friend button and its QR show only when
// LINE_ADD_FRIEND_URL is set; without it the page offers sign-in only.
export const welcome = {
  pageTitle: "เงินทริป จบในกลุ่ม LINE",
  description: "เก็บเงินกองกลางหรือแค่จดรายจ่าย แล้วเคลียร์เงินตอนจบ ในกลุ่ม LINE ของแก๊งคุณ",
  heading: "เงินทริป จบในกลุ่ม LINE",
  lead: "เก็บเงินกองกลางก่อนเที่ยว หรือแค่จดว่าใครจ่ายอะไร แล้วเคลียร์เงินตอนจบในที่เดียว",
  addFriend: "เพิ่มเพื่อนใน LINE",
  signIn: "เข้าสู่ระบบด้วย LINE",
  haveTrip: "มีทริปอยู่แล้ว เข้าสู่ระบบ",
  qrLabel: "อยู่บนคอม สแกน QR นี้ด้วยมือถือเพื่อเพิ่มเพื่อนใน LINE",
  qrAlt: "QR เพิ่มเพื่อนบอททริปป่วนใน LINE",

  pointsTitle: "ทำไมแก๊งเพื่อนใช้ทริปป่วน",
  points: [
    { title: "ไม่ต้องโหลดแอปเพิ่ม", body: "เปิดจากแชท LINE ของกลุ่มได้เลย เพื่อนกดลิงก์เชิญแล้วเข้าร่วมทริปได้ทันที" },
    { title: "มีกองกลางหรือไม่มีก็ได้", body: "ไม่เก็บเงินก็จดรายจ่าย หารกัน หรือเลี้ยงทั้งแก๊งได้ ตั้งงบไว้ดูว่าเหลือเท่า\u2060ไหร่" },
    { title: "เก็บเงินแล้วสลิปไม่หายในแชท", body: "ส่งสลิปในแอป เราอ่าน QR และเช็กว่าสลิปไม่เคยใช้มาก่อน แล้วคนถือเงินกดยืนยัน ทุกคนเห็นยอดกองกลาง" },
  ],

  stepsTitle: "เริ่มใน 3 ขั้น",
  stepAddFriend: "เพิ่มบอททริปป่วนเป็นเพื่อนใน LINE",
  stepSignIn: "เข้าสู่ระบบด้วย LINE",
  steps: ["สร้างทริป แล้วส่งลิงก์เชิญเข้ากลุ่ม LINE", "เก็บเงินเข้ากองกลาง หรือจดรายจ่ายแรก"],

  moneyNote: "ทริปป่วนช่วยจดเงิน ไม่ได้ถือเงินแทนใคร ทุกคนโอนตรงหากัน หรือเข้าบัญชีคนถือเงินของทริป",
  privacyLink: "ข้อมูลที่เราเก็บและใช้",
};
