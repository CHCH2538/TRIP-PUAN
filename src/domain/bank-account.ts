/**
 * A bank account as a Receiving method (SUC-87, ADR 0008): the bank, the account number and the account
 * name. The payer copies these by hand into their bank app, so nothing here can check that the account
 * exists: there is no public check digit for Thai account numbers.
 */

/**
 * The banks a person can pick, by Bank of Thailand institution code. Fixed in code: the server accepts
 * no other code. Each code was checked by hand against the Bank of Thailand's own list (FI_CODE.xlsx,
 * "รหัสอ้างอิงของสถาบันการเงิน", linked from
 * https://www.bot.or.th/th/our-services/data-acquisition-publication/da-and-standard/standard-code.html,
 * the copy updated 10 Nov 2026). In the order the picker shows them. Names are in the strings
 * (`banks`), by code.
 */
export const BANK_CODES = [
  "004", // Kasikornbank
  "014", // Siam Commercial Bank
  "002", // Bangkok Bank
  "006", // Krung Thai Bank
  "025", // Bank of Ayudhya (Krungsri)
  "011", // TMBThanachart Bank (ttb)
  "030", // Government Savings Bank
  "034", // Bank for Agriculture and Agricultural Cooperatives
  "033", // Government Housing Bank
  "024", // United Overseas Bank (Thai)
  "022", // CIMB Thai Bank
  "069", // Kiatnakin Phatra Bank
  "067", // TISCO Bank
  "073", // Land and Houses Bank
  "070", // Industrial and Commercial Bank of China (Thai)
  "071", // Thai Credit Bank
  "066", // Islamic Bank of Thailand
] as const;

export type BankCode = (typeof BANK_CODES)[number];

export const isBankCode = (value: unknown): value is BankCode => (BANK_CODES as readonly unknown[]).includes(value);

export type BankAccount = { bankCode: BankCode; number: string; name: string };

/** 10 to 15 digits: the widest range Thai banks use. No per-bank length is published, so none is checked. */
const ACCOUNT_NUMBER = /^\d{10,15}$/;

/** The account number as digits only (spaces and dashes dropped), or null when it isn't 10 to 15 digits. */
export function parseBankAccountNumber(input: string): string | null {
  const digits = input.replace(/[\s-]/g, "");
  return ACCOUNT_NUMBER.test(digits) ? digits : null;
}

/** The longest account name kept. A sealed name of this length must fit its column (schema.ts). */
export const BANK_ACCOUNT_NAME_MAX_LENGTH = 100;

/**
 * What an account name may hold: Thai and Latin letters, Thai marks, digits, spaces, and the few signs
 * names and company names use. No control characters, no line breaks, nothing a message could be built
 * from. Every allowed character is at most 3 bytes in UTF-8 (the sealed size is worked out from that).
 */
const ACCOUNT_NAME = /^[A-Za-z0-9ก-ฺเ-๎ .,'&()/-]+$/;

/** A Thai consonant or a Latin letter: a name has at least one (digits and signs alone name nobody). */
const LETTER = /[A-Za-zก-ฮ]/;

/**
 * The account name as kept: NFC, outer spaces dropped and runs of spaces made one. Null when it is
 * empty, too long, holds a character outside the allowlist, or has no letter in it.
 */
export function parseBankAccountName(input: string): string | null {
  const name = input.normalize("NFC").trim().replace(/ {2,}/g, " ");
  if (name.length === 0 || name.length > BANK_ACCOUNT_NAME_MAX_LENGTH || !ACCOUNT_NAME.test(name) || !LETTER.test(name)) return null;
  return name;
}

/**
 * A bank account with its number cut to the last 4 digits and its name shortened: the only form that
 * may leave the server by default (ADR 0008 §7), the account's owner included. Branded, so a whole
 * account can't be passed where a masked one is expected. Screens show it as "{bank} ···· {last4}".
 */
export type MaskedBankAccount = {
  readonly bankCode: BankCode;
  readonly last4: string;
  readonly shortName: string;
  readonly __brand: "MaskedBankAccount";
};

/** THE masking of a bank account. Nothing else may shorten a number or a name. */
export function maskBankAccount(account: BankAccount): MaskedBankAccount {
  return { bankCode: account.bankCode, last4: account.number.slice(-4), shortName: shortAccountName(account.name) } as MaskedBankAccount;
}

/** A letter a short name can end on: not a Thai leading vowel or a sign, which never stand alone. */
const INITIAL = /[A-Za-z0-9ก-ฮ]/;

const initialOf = (word: string) => [...word].find((char) => INITIAL.test(char));

/**
 * An account name as its first word and one initial (ADR 0008 §7.1: "บุญมา สมใจ" → "บุญมา ส."), so a
 * payer can recognise it without the page carrying the full name. The initial is the last word's, or
 * the nearest word before it that has a letter or digit; no word in between is kept, however many the
 * name has. A name of one word, or with nothing to end on after the first, keeps only its first letter.
 */
function shortAccountName(name: string): string {
  const [first = "", ...rest] = name.split(" ");
  const initial = rest.reverse().map(initialOf).find((char) => char !== undefined);
  return initial ? `${first} ${initial}.` : `${initialOf(first) ?? ""}.`;
}
