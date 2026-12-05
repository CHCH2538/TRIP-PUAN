/**
 * LINE's in-app browser (incl. LIFF) puts " Line/<version>" in its user agent. Read on the server
 * from the request headers only: sign-in skips its screen there, and My Trips hides sign-out. The
 * one browser read is the share button's (liff-share-link.ts, SUC-80), which only picks a link.
 */
export function isInsideLine(userAgent: string | null): boolean {
  return userAgent !== null && / Line\//i.test(userAgent);
}
