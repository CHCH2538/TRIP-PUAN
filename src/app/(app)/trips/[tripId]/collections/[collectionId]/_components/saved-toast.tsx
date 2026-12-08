"use client";

import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { Toast } from "@/components/tp/toast";

/**
 * Another part of the screen (the celebration share) hands its result line here, so the screen keeps one
 * toast and two never stack (A-30). The listener calls preventDefault to say it took the line.
 */
export const SCREEN_TOAST_EVENT = "tp:screen-toast";
export type ScreenToastDetail = { message: string; isSent: boolean };

/**
 * The queries that ask for a one-time toast: `?recorded=<memberId>` (S08), `?deleted=<number>` (Trip
 * home), `&payment=<paymentId>` (S08's one-time celebration share, SUC-45), and `?lowered=all|<memberId>`
 * (S08 after the Trip creator lowers an amount, SUC-106).
 */
const TOAST_PARAMS = ["recorded", "deleted", "payment", "lowered"] as const;

export type SavedToastProps = {
  /** The one line: "บันทึกแล้ว กายจ่าย ฿5,000", "ลบเก็บเงินรอบที่ 2 แล้ว". */
  message: string;
  /** The same screen without the toast query. Defaults to the current URL minus TOAST_PARAMS. */
  clearHref?: string;
  /** On a screen with the Trip's TabBar (Trip home): sit clear above it. Otherwise 24px off the bottom. */
  aboveTabBar?: boolean;
  /** S08 with the viewer's pinned PayBar: sit clear above it, so the "จ่าย" button stays in view. */
  abovePayBar?: boolean;
};

/** The PayBar's height (12px + a 52px button + at least 16px or the safe area) plus a 16px gap. */
const PAY_BAR_CLEARANCE = "bottom-[calc(96px+env(safe-area-inset-bottom))]";

/** The current URL without the toast query, keeping any other query and the hash. */
function currentWithoutToastQuery(): string {
  const url = new URL(window.location.href);
  for (const name of TOAST_PARAMS) url.searchParams.delete(name);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * A one-time confirmation that travels in the URL, because the Server Action redirects. On mount it
 * swaps the URL for `clearHref` with history.replaceState, which the App Router syncs without a
 * server render: the toast keeps showing, and a reload or Back never brings it back. The history
 * state is null, so nothing from a form goes into history.
 *
 * The message arrives with the page, so Toast mounts its live region empty and puts the words in
 * after mount: screen readers announce them (C-6).
 */
export function SavedToast({ message, clearHref, aboveTabBar, abovePayBar }: SavedToastProps) {
  const [shown, setShown] = useState(message);
  const [failed, setFailed] = useState(false);
  // A new message (another save on the same screen) shows again.
  const [seen, setSeen] = useState(message);
  if (message !== seen) {
    setSeen(message);
    setShown(message);
  }

  useEffect(() => {
    window.history.replaceState(null, "", clearHref ?? currentWithoutToastQuery());
  }, [message, clearHref]);

  useEffect(() => {
    const take = (event: Event) => {
      const { message: next, isSent } = (event as CustomEvent<ScreenToastDetail>).detail;
      event.preventDefault();
      setFailed(!isSent);
      setShown(next);
    };
    window.addEventListener(SCREEN_TOAST_EVENT, take);
    return () => window.removeEventListener(SCREEN_TOAST_EVENT, take);
  }, []);

  const dismiss = useCallback(() => setShown(""), []);

  return (
    <Toast
      message={shown}
      icon={failed ? X : undefined}
      onDismiss={dismiss}
      aboveTabBar={aboveTabBar}
      className={abovePayBar && !aboveTabBar ? PAY_BAR_CLEARANCE : undefined}
    />
  );
}
