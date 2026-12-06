// Trip settings (S17), the Money holder section (SUC-43): who holds the money, since when that is
// locked, and the account it comes into. Changing WHO stays on the Members sheet (S16); changing the
// account is the Money holder's own flow (SUC-48). Masked IDs only.
export const moneyHolder = {
  title: "คนถือเงิน",
  /** Under the holder's name once the first Payment is confirmed: nobody can change who anymore. */
  locked: "ล็อกตั้งแต่ {date}",
  /** Under the holder's name before that: the row links to the Members screen. */
  changeInMembers: "เปลี่ยนคนถือเงินได้ในหน้าสมาชิก",
  /** The receiving account row's sub while no PromptPay is set yet. */
  notSet: "ยังไม่ได้ใส่",
  /** Under the account for anyone who isn't the Money holder (the row has no link for them). */
  onlyHolder: "เฉพาะ{name}เปลี่ยนบัญชีทริปได้",
  /** SUC-86 (designer 12288): under the Trip account's row, for the Money holder. */
  note: "บัญชีนี้ใช้กับทริปนี้เท่านั้น บัญชีส่วนตัวของคุณ (ใช้รับเงินคืนจากเพื่อน) แก้ได้ที่ \u201cบัญชีของฉัน\u201d",
} as const;
