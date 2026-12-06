// SUC-87 (ADR 0008): the banks a bank account can be at, by Bank of Thailand code (the fixed list is
// BANK_CODES in src/domain/bank-account.ts). Short names: for the bank picker, beside a masked account
// number ("KBank ···· 7890") and in a 1:1 notice. No logos.
import type { Strings } from "@/strings";

export const banks = {
  "004": "KBank",
  "014": "SCB",
  "002": "Bangkok Bank",
  "006": "Krungthai",
  "025": "Krungsri",
  "011": "ttb",
  "030": "GSB",
  "034": "BAAC",
  "033": "GH Bank",
  "024": "UOB",
  "022": "CIMB Thai",
  "069": "KKP",
  "067": "TISCO",
  "073": "LH Bank",
  "070": "ICBC (Thai)",
  "071": "Thai Credit",
  "066": "Islamic Bank",
} as const satisfies Strings["banks"];
