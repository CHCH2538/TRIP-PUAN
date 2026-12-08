"use client";

import { useEffect, useEffectEvent, useId, useState } from "react";
import { Check, Share2, X } from "lucide-react";
import { Button } from "@/components/tp/button";
import { buttonVariants } from "@/components/tp/button-variants";
import { Icon } from "@/components/tp/icon";
import { Toast } from "@/components/tp/toast";
import type { ShareMessage } from "@/domain/share-cards";
import { canShareToLine, shareToLine } from "@/lib/liff";
import { clearPendingShare, liffShareUrl, pendingSharePosition } from "@/lib/liff-share-link";
import { cn } from "@/lib/utils";
import { useText } from "@/strings/text";
import { share as thShare } from "@/strings/th/share";

type Props = {
  /** What LINE sends with shareTargetPicker: a share card (C1, C2...) or text. */
  messages: ShareMessage[];
  /** LINE's share URL (https://line.me/R/share?text=...), for anywhere the picker can't open. */
  fallbackUrl: string;
  label: string;
  className?: string;
  /**
   * Hands the result line to the screen's own toast instead of showing one here, so a screen with
   * its own toast (S04) never stacks two at the same spot (A-30). `isSent` false: nothing went out.
   */
  onResult?: (result: { message: string; isSent: boolean }) => void;
};

/**
 * "แชร์ในกลุ่ม": LIFF shareTargetPicker inside LINE, so the card goes out as the person's own
 * message; outside LINE (and until LIFF answers) a plain link to LINE's share URL.
 *
 * SUC-80: inside LINE on a page opened by its normal URL, LIFF has no session and the picker can't
 * open. The button then goes to the same page through liff.line.me, where the picker opens by itself,
 * once, for the button that was pressed. If it still can't open there, LINE's share URL is the way.
 * `data-share-button` is on every share button, so each knows its place among them on the page.
 */
export function ShareToGroupButton({ messages, fallbackUrl, label, className, onResult }: Props) {
  const t = useText("share", thShare);
  const id = useId();
  const [canShare, setCanShare] = useState(false);
  const [liffUrl, setLiffUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; isSent: boolean } | null>(null);

  const share = async () => {
    setBusy(true);
    const result = await shareToLine(messages);
    setBusy(false);
    // A picker that failed now won't work on a second try either: offer the share link instead.
    if (result === "unavailable") setCanShare(false);
    const next = result === "sent" ? { message: t.sent, isSent: true } : { message: t.cancelled, isSent: false };
    if (onResult) onResult(next);
    else setFeedback(next);
  };
  const openPicker = useEffectEvent(share);

  useEffect(() => {
    let isLive = true;
    canShareToLine().then((ok) => {
      if (!isLive) return;
      setCanShare(ok);
      const buttons = Array.from(document.querySelectorAll("[data-share-button]"), (button) => button.getAttribute("data-share-button"));
      const position = buttons.indexOf(id);
      if (!ok) return setLiffUrl(liffShareUrl(position));
      if (pendingSharePosition() !== position) return;
      // The mark goes first, so Back or a reload never opens the picker again.
      clearPendingShare();
      openPicker();
    });
    return () => {
      isLive = false;
    };
  }, [id]);

  return (
    <>
      {canShare ? (
        <Button variant="line" icon={Share2} busy={busy} busyLabel={t.opening} onClick={share} className={className} data-share-button={id}>
          {label}
        </Button>
      ) : (
        <a
          // Through LIFF: the same tab, so LINE opens it as a LIFF page. LINE's share URL: a new tab.
          {...(liffUrl ? { href: liffUrl } : { href: fallbackUrl, target: "_blank", rel: "noopener noreferrer" })}
          className={cn(buttonVariants({ variant: "line" }), className)}
          data-share-button={id}
        >
          <Icon icon={Share2} />
          <span>{label}</span>
        </a>
      )}
      {onResult ? null : (
        <Toast message={feedback?.message} icon={feedback?.isSent === false ? X : Check} onDismiss={() => setFeedback(null)} />
      )}
    </>
  );
}
