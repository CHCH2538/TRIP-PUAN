// SUC-87 (ADR 0008): the banks a bank account can be at, by Bank of Thailand code (the fixed list is
// BANK_CODES in src/domain/bank-account.ts). Short names, as people say them: for the bank picker, beside
// a masked account number ("กสิกรไทย ···· 7890") and in a 1:1 notice. No logos.
import type { BankCode } from "@/domain/bank-account";

export const banks = {
  "004": "กสิกรไทย",
  "014": "ไทยพาณิชย์",
  "002": "กรุงเทพ",
  "006": "กรุงไทย",
  "025": "กรุงศรี",
  "011": "ทีทีบี",
  "030": "ออมสิน",
  "034": "ธ.ก.ส.",
  "033": "ธอส.",
  "024": "ยูโอบี",
  "022": "ซีไอเอ็มบี ไทย",
  "069": "เกียรตินาคินภัทร",
  "067": "ทิสโก้",
  "073": "แลนด์ แอนด์ เฮ้าส์",
  "070": "ไอซีบีซี (ไทย)",
  "071": "ไทยเครดิต",
  "066": "อิสลามแห่งประเทศไทย",
} as const satisfies Record<BankCode, string>;
