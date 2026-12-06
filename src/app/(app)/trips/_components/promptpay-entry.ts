import type { PromptPayId } from "@/domain/promptpay-id";

/**
 * How the Money holder gave their PromptPay (SUC-48): typed, or read from their own bank QR and
 * confirmed. The QR's text goes to the server, which parses it again; the picture never leaves the
 * device and is never kept.
 */
export type PromptPayEntry =
  | { kind: "typed"; text: string }
  | { kind: "qr"; payload: string; id: PromptPayId; hadAmount: boolean };

/** Why a picture was refused. One plain message each (strings: receivingAccount.refused). */
export type QrRefusal = "no-qr" | "not-payment" | "not-promptpay" | "damaged";

export type QrReadResult = { ok: true; payload: string; id: PromptPayId; hadAmount: boolean } | { ok: false; reason: QrRefusal };

/** Reads a picked picture in the browser: decodes the QR, then checks it is a PromptPay transfer QR. */
export type ReadQr = (file: File) => Promise<QrReadResult>;

export const emptyPromptPayEntry: PromptPayEntry = { kind: "typed", text: "" };

/** SUC-86, which account becomes the Trip account: a copy of the person's own Personal account, or one entered for this Trip. */
export type AccountChoice = "personal" | "separate";

/**
 * What a screen sends for the chosen Trip account (trip-account.ts on the server): Create Trip, accepting
 * the Money holder role and the Trip account's own screen. "personal" sends the choice and never a
 * number, whatever was typed before the choice: the server copies the Personal account itself. A separate
 * account sends one of the typed ID or the QR's text, never both: the server reads the QR itself.
 */
export function tripAccountSent(
  account: AccountChoice,
  entry: PromptPayEntry,
): { tripAccount: "personal" } | { tripAccount: "separate"; promptPayId: string } | { tripAccount: "separate"; promptPayQr: string } {
  if (account === "personal") return { tripAccount: "personal" };
  return entry.kind === "qr" ? { tripAccount: "separate", promptPayQr: entry.payload } : { tripAccount: "separate", promptPayId: entry.text };
}
