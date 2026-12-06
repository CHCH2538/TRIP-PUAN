import { DELETE_PHRASES } from "@/strings/delete-phrases";

/** Trimmed, NFC, runs of spaces as one, lower case (Thai has no case, so this only touches English). */
const tidy = (text: string) => text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

const PHRASES = Object.values(DELETE_PHRASES).map(tidy);

/**
 * Whether the typed text is the delete-account phrase: "ลบบัญชี" or "delete my account", in either
 * language whatever the screen's, so the server can check it without knowing the locale. The sheet
 * wakes its button with this, and the Server Action must check the form's `confirm` with it again.
 */
export function matchesDeletePhrase(typed: string): boolean {
  return PHRASES.includes(tidy(typed));
}
