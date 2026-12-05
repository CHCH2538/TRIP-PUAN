// SUC-80, browser only. A page opened inside LINE by its normal URL has no LIFF session, so LINE's
// share picker can't open there (canShare in liff.ts). "แชร์ในกลุ่ม" then goes to the same page through
// liff.line.me, with a mark in the address: which share button on the page was pressed (its position,
// 0 to 99). Nothing else rides on it, and the reopened page reads it only to open that button's picker
// once. No LIFF SDK here: only the address and the user agent are read.
import { isInsideLine } from "./inside-line";
import { isLiffId } from "./liff-id";

const SHARE_PARAM = "share";

/**
 * This page's liff.line.me link for the share button at `position`. Null outside LINE's browser,
 * without a LIFF ID, or on a page already reopened this way: one hop only, after that LINE's share
 * URL is the way.
 */
export function liffShareUrl(position: number): string | null {
  // Read here, not at module load, so it is inlined at build time and tests can set it.
  const liffId = process.env.NEXT_PUBLIC_LIFF_ID;
  if (!isLiffId(liffId) || !isInsideLine(window.navigator.userAgent) || pendingSharePosition() !== null) return null;
  // The path and query only: LIFF puts LINE's tokens in the fragment.
  const url = new URL(window.location.href);
  url.searchParams.set(SHARE_PARAM, String(position));
  return `https://liff.line.me/${liffId}${url.pathname}${url.search}`;
}

/** On a page reopened to share: the position of the button that asked. Null on any other page. */
export function pendingSharePosition(): number | null {
  const value = new URLSearchParams(window.location.search).get(SHARE_PARAM);
  return value !== null && /^\d{1,2}$/.test(value) ? Number(value) : null;
}

/**
 * Takes the mark off the address without reloading, so Back or a reload never opens the picker again.
 * Only once canShareToLine has answered: until then LIFF checks this exact address (mayInit in liff.ts).
 */
export function clearPendingShare(): void {
  const url = new URL(window.location.href);
  url.searchParams.delete(SHARE_PARAM);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}
