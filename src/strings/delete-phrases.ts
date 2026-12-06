/**
 * The phrase typed to delete an account, in each language (SUC-54). Both are accepted whatever the
 * screen's language (matchesDeletePhrase), so the sheet needs both. Kept here, apart from the
 * catalogues, so the browser bundle gets these two lines and no other language's text (SUC-30).
 */
export const DELETE_PHRASES = { th: "ลบบัญชี", en: "delete my account" } as const;
