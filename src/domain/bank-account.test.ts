import { describe, expect, it } from "vitest";
import { BANK_ACCOUNT_NAME_MAX_LENGTH, BANK_CODES, isBankCode, maskBankAccount, parseBankAccountName, parseBankAccountNumber } from "./bank-account";
import { maskReceivingMethod, sameReceivingMethod, type ReceivingMethod } from "./receiving-method";

// Obviously fake values only (the repo is public): no real account number or name.
const FAKE_NUMBER = "1234567890";

describe("the bank list (ADR 0008 §3)", () => {
  it("is a fixed list of 3-digit codes, each once", () => {
    expect(BANK_CODES.length).toBeGreaterThan(0);
    for (const code of BANK_CODES) expect(code).toMatch(/^\d{3}$/);
    expect(new Set(BANK_CODES).size).toBe(BANK_CODES.length);
  });

  it("knows a code on the list and no other", () => {
    expect(isBankCode("004")).toBe(true);
    expect(isBankCode("999")).toBe(false);
    expect(isBankCode("4")).toBe(false);
    expect(isBankCode(4)).toBe(false);
    expect(isBankCode(undefined)).toBe(false);
  });
});

describe("parseBankAccountNumber", () => {
  it("takes 10 to 15 digits, dropping spaces and dashes", () => {
    expect(parseBankAccountNumber(FAKE_NUMBER)).toBe(FAKE_NUMBER);
    expect(parseBankAccountNumber("123-4-56789-0")).toBe(FAKE_NUMBER);
    expect(parseBankAccountNumber(" 123 456 789 012 345 ")).toBe("123456789012345");
  });

  it.each(["", "123456789", "1234567890123456", "12345abcde", "1234567890x", "๑๒๓๔๕๖๗๘๙๐", "+1234567890"])("refuses %j", (input) => {
    expect(parseBankAccountNumber(input)).toBeNull();
  });
});

describe("parseBankAccountName", () => {
  it("keeps Thai and Latin names, trimmed, with single spaces", () => {
    expect(parseBankAccountName("  บุญมา   สมใจ ")).toBe("บุญมา สมใจ");
    expect(parseBankAccountName("น.ส. บุญมา สมใจ")).toBe("น.ส. บุญมา สมใจ");
    expect(parseBankAccountName("Boonma Somjai")).toBe("Boonma Somjai");
    expect(parseBankAccountName("บจก. ทดสอบ (ไทย) & Co.")).toBe("บจก. ทดสอบ (ไทย) & Co.");
  });

  it("refuses an empty name, one too long, and anything outside the allowlist", () => {
    expect(parseBankAccountName("")).toBeNull();
    expect(parseBankAccountName("   ")).toBeNull();
    expect(parseBankAccountName("ก".repeat(BANK_ACCOUNT_NAME_MAX_LENGTH))).not.toBeNull();
    expect(parseBankAccountName("ก".repeat(BANK_ACCOUNT_NAME_MAX_LENGTH + 1))).toBeNull();
    for (const bad of ["บุญมา\nสมใจ", "บุญมา\tสมใจ", "บุญมา\u0000", "<b>บุญมา</b>", "บุญมา: สมใจ", "บุญมา 😀", "บุญมา​สมใจ", "v1:abc:def"]) {
      expect(parseBankAccountName(bad)).toBeNull();
    }
  });

  it("refuses a name with no letter in it: digits and signs alone name nobody", () => {
    for (const bad of ["12345", "(1)", ". , -", "& / '", "ๆ", "เ า"]) expect(parseBankAccountName(bad)).toBeNull();
    expect(parseBankAccountName("ก")).toBe("ก");
    expect(parseBankAccountName("7 A")).toBe("7 A");
  });

  it("a kept name is never more than 3 bytes a character, so its sealed size is bounded", () => {
    const longest = parseBankAccountName("ก".repeat(BANK_ACCOUNT_NAME_MAX_LENGTH))!;
    expect(Buffer.byteLength(longest, "utf8")).toBe(3 * BANK_ACCOUNT_NAME_MAX_LENGTH);
  });
});

describe("maskBankAccount: the only form that leaves the server by default", () => {
  it("keeps the bank, the last 4 digits and a shortened name", () => {
    expect(maskBankAccount({ bankCode: "004", number: FAKE_NUMBER, name: "บุญมา สมใจ" })).toEqual({ bankCode: "004", last4: "7890", shortName: "บุญมา ส." });
  });

  it("never carries the whole number or the whole name", () => {
    const masked = JSON.stringify(maskBankAccount({ bankCode: "014", number: "123456789012345", name: "บุญมา สมใจ" }));
    expect(masked).not.toContain("12345678901");
    expect(masked).not.toContain("สมใจ");
  });

  it.each([
    ["บุญมา สมใจ", "บุญมา ส."],
    // A Thai word that starts with a leading vowel is shortened to its first consonant.
    ["บุญมา ใจดี", "บุญมา จ."],
    ["Boonma Somjai", "Boonma S."],
    // ADR 0008 §7.1: the first word and one initial, however many words the name has. Never a middle word.
    ["Boonma Somjai Jr", "Boonma J."],
    ["น.ส. บุญมา สมใจ", "น.ส. ส."],
    ["บจก. ทดสอบ (ไทย) & Co.", "บจก. C."],
    // One word: only its first letter, never the whole name.
    ["บุญมาสมใจ", "บ."],
    ["(ทดสอบ)", "ท."],
    // No later word has a letter to end on: as one word.
    ["Boonma &", "B."],
  ])("shortens %j to %j", (name, short) => {
    expect(maskBankAccount({ bankCode: "004", number: FAKE_NUMBER, name }).shortName).toBe(short);
  });

  it("a short name always has a letter or digit before its full stop", () => {
    for (const name of ["บุญมา สมใจ", "Boonma Somjai Jr", "ก", "A & (1)", "1 ก"]) {
      expect(maskBankAccount({ bankCode: "004", number: FAKE_NUMBER, name }).shortName).toMatch(/[A-Za-z0-9ก-ฮ]\.$/);
    }
  });
});

describe("Receiving method", () => {
  const phone: ReceivingMethod = { kind: "promptpay", id: { kind: "phone", value: "0898765432" } };
  const bank: ReceivingMethod = { kind: "bank", account: { bankCode: "004", number: FAKE_NUMBER, name: "บุญมา สมใจ" } };

  it("masks either kind", () => {
    expect(maskReceivingMethod(phone)).toEqual({ kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5432", last4: "5432" });
    expect(maskReceivingMethod(bank)).toEqual({ kind: "bank", account: { bankCode: "004", last4: "7890", shortName: "บุญมา ส." } });
  });

  it("is the same only when every opened value is", () => {
    expect(sameReceivingMethod(phone, { kind: "promptpay", id: { kind: "phone", value: "0898765432" } })).toBe(true);
    expect(sameReceivingMethod(phone, { kind: "promptpay", id: { kind: "phone", value: "0811111111" } })).toBe(false);
    expect(sameReceivingMethod(phone, bank)).toBe(false);
    expect(sameReceivingMethod(bank, phone)).toBe(false);
    expect(sameReceivingMethod(bank, { kind: "bank", account: { ...bank.account } })).toBe(true);
    expect(sameReceivingMethod(bank, { kind: "bank", account: { ...bank.account, bankCode: "014" } })).toBe(false);
    expect(sameReceivingMethod(bank, { kind: "bank", account: { ...bank.account, number: "1234567891" } })).toBe(false);
    expect(sameReceivingMethod(bank, { kind: "bank", account: { ...bank.account, name: "บุญมา สมจิต" } })).toBe(false);
  });
});
