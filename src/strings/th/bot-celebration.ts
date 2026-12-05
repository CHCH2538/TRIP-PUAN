// Celebration cards (SUC-45). The bot pushes one into the Trip's linked LINE group when a Collection
// becomes fully paid, or the bigger "all paid" card when every Collection is. When the push quota is
// used up, the Money holder shares the same card with shareTargetPicker, so the words never say who
// sent it. Owner pick, 5 Dec 2026: card A (Flex shapes) for one Collection, card C (stamped pass,
// APNG) for all of them. Group rule (SUC-77): the Collection name, "ครบ N คน" and the round count only.
// No Member name and no ฿ figure, the Pool total included; never the Trip name (it may name a place).
export const botCelebration = {
  collection: {
    /** Big words in the shapes hero. */
    hero: "ครบแล้ว",
    label: "รอบเก็บเงินครบแล้ว",
    body: "ทุกคนจ่ายครบแล้ว ขอบคุณทุกคน",
    paidLabel: "จ่ายแล้ว",
    paidValue: "ครบ {count} คน",
    alt: "{collection} ครบแล้ว ทุกคนจ่ายครบ {count} คน",
  },
  all: {
    label: "ครบทุกรอบแล้ว",
    title: "เงินกองกลางครบแล้ว",
    body: "ทุกคนจ่ายครบทุกรอบแล้ว ขอบคุณที่ช่วยกัน",
    roundsLabel: "เก็บเงิน",
    roundsValue: "{rounds} รอบ · ครบ {count} คน",
    alt: "เงินกองกลางครบทุกรอบแล้ว เก็บเงิน {rounds} รอบ ทุกคนจ่ายครบ {count} คน",
  },
  open: "เปิดในแอป",
} as const;
