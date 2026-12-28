"use client";

import { useRef, useState, type ReactNode, type TouchEvent } from "react";
import { Dialog } from "radix-ui";
import { ImageOff, Maximize2, X } from "lucide-react";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { Icon } from "@/components/tp/icon";
import { cn } from "@/lib/utils";
import { safeReceiptSrc } from "./receipt-src";
import { useText } from "@/strings/text";
import { receipts as thReceipts } from "@/strings/th/receipts";

export type ReceiptViewerProps = {
  /** The Receipt image: an object URL, the private image route or a signed URL (see safeReceiptSrc). */
  src: string;
  /** What the picture is, for screen readers: "รูปใบเสร็จของ ราเมน". */
  alt: string;
  /** The element that opens the viewer (the thumbnail button). Focus goes back to it on close. */
  trigger?: ReactNode;
  /** Controlled open state, for a viewer opened without a trigger. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** SUC-75: the viewer's own words for a picture that is not a Receipt (a Slip). */
  labels?: { title: string; close: string; failed: string; failedBody: string };
  /** SUC-117: between the photo and the close button: a way to the other photos, when there are more. */
  controls?: ReactNode;
};

const fade = "data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none";

/** SUC-75 item 11: a swipe down closes past 96px, or on a downward flick faster than 0.5px/ms. */
const CLOSE_DISTANCE = 96;
const FLICK_SPEED = 0.5;
/** The navy loses 40% of its strength by 200px down. */
const FADE_AT = 200;
const FADE_BY = 0.4;
const SPRING_MS = 200;

type Swipe = { x: number; y: number; dy: number; lastY: number; lastAt: number; speed: number; state: "undecided" | "down" | "out" };

/**
 * A Receipt, full screen on navy: the title on top, the photo in the middle and one full-width glass close
 * button in a bottom bar, where a thumb reaches (SUC-75 item 11). A Radix dialog: focus moves in (to the
 * close button) and is trapped, Escape closes it, and focus returns to the thumbnail. A swipe down with one
 * finger on an unzoomed page closes it too; anything else (two fingers, a zoomed page, a sideways or upward
 * drag) is left to the photo, so pinch zoom and the browser's own long-press save still work in LINE. The
 * image is a plain <img> (the route is private and no-store; next/image would cache it on our server).
 */
export function ReceiptViewer({ src, alt, trigger, open, onOpenChange, labels, controls }: ReceiptViewerProps) {
  const t = { ...useText("receipts", thReceipts).viewer, ...labels };
  const safeSrc = safeReceiptSrc(src);
  // Keyed by src, so a new src (a fresh signed URL) tries again.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const isFailed = safeSrc === null || failedSrc === safeSrc;

  // The drag is transient and per frame: it goes straight to the DOM, not through state.
  const areaRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const swipe = useRef<Swipe | null>(null);

  const paint = (dy: number, spring: boolean) => {
    const area = areaRef.current;
    const overlay = overlayRef.current;
    if (!area || !overlay) return;
    const moving = dy > 0 && !spring;
    area.style.transition = spring ? `transform ${SPRING_MS}ms ease-out` : "none";
    area.style.transform = moving ? `translateY(${dy}px)` : "";
    overlay.style.transition = spring ? `opacity ${SPRING_MS}ms ease-out` : "none";
    overlay.style.opacity = moving ? String(1 - Math.min(dy / FADE_AT, 1) * FADE_BY) : "";
  };
  const reducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;

  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const first = event.touches[0];
    if (!first || event.touches.length !== 1 || zoomed()) {
      swipe.current = null;
      paint(0, true);
      return;
    }
    const { clientX, clientY } = first;
    swipe.current = { x: clientX, y: clientY, dy: 0, lastY: clientY, lastAt: performance.now(), speed: 0, state: "undecided" };
  };
  const onTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s) return;
    const first = event.touches[0];
    if (!first || event.touches.length !== 1 || zoomed()) {
      swipe.current = null;
      paint(0, true);
      return;
    }
    const { clientX, clientY } = first;
    const dy = clientY - s.y;
    if (s.state === "undecided") {
      // The first clear move decides: mostly downward is ours, anything else belongs to the photo.
      if (Math.hypot(clientX - s.x, dy) < 4) return;
      s.state = dy > 0 && dy > Math.abs(clientX - s.x) ? "down" : "out";
    }
    if (s.state !== "down") return;
    const now = performance.now();
    if (now > s.lastAt) s.speed = (clientY - s.lastY) / (now - s.lastAt);
    s.lastY = clientY;
    s.lastAt = now;
    s.dy = Math.max(dy, 0);
    if (!reducedMotion()) paint(s.dy, false);
  };
  const onTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s || event.touches.length > 0) return;
    swipe.current = null;
    if (s.state === "down" && (s.dy > CLOSE_DISTANCE || (s.dy > 0 && s.speed > FLICK_SPEED))) {
      closeRef.current?.click();
      return;
    }
    paint(0, true);
  };
  const onTouchCancel = () => {
    swipe.current = null;
    paint(0, true);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <Dialog.Trigger asChild>{trigger}</Dialog.Trigger> : null}
      <Dialog.Portal>
        <Dialog.Overlay ref={overlayRef} className={cn("fixed inset-0 z-50 bg-navy", fade)} />
        <Dialog.Content aria-describedby={undefined} className={cn("fixed inset-0 z-50 flex flex-col text-cream outline-none", fade)}>
          <div className="shrink-0 pt-[max(20px,env(safe-area-inset-top))] pr-[max(20px,env(safe-area-inset-right))] pl-[max(20px,env(safe-area-inset-left))]">
            <Dialog.Title className="m-0 text-[17px] leading-[1.3] font-bold">{t.title}</Dialog.Title>
          </div>
          <div
            ref={areaRef}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            onTouchCancel={onTouchCancel}
            className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] place-items-center px-3 pt-2 pb-2"
          >
            {isFailed ? (
              // SUC-76: the button loads the same photo again in place (a src it doesn't trust gets none).
              <ChangedNotice
                title={t.failed}
                body={t.failedBody}
                action={safeSrc ? t.failedAction : undefined}
                onRetry={() => setFailedSrc(null)}
                className="mt-0 w-full max-w-sm"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- private, no-store image (dev-lead)
              <img
                src={safeSrc}
                alt={alt}
                onError={() => setFailedSrc(safeSrc)}
                className="block max-h-full max-w-full bg-cream object-contain"
              />
            )}
          </div>
          <div className="shrink-0 pt-3 pr-[max(16px,env(safe-area-inset-right))] pb-[max(16px,env(safe-area-inset-bottom))] pl-[max(16px,env(safe-area-inset-left))]">
            {controls}
            <Dialog.Close
              ref={closeRef}
              // Glass is always round: a lens over the navy, so the label reads on any photo edge.
              className="tp-glass inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full border-0 text-[16px] font-bold text-cream"
            >
              <Icon icon={X} />
              {t.close}
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export type ReceiptThumbProps = {
  src: string;
  /** The full-screen image's alt: "รูปใบเสร็จของ {title}". */
  alt: string;
  /** sm: inside the S11 field (64px wide). md: Expense detail (96px wide). */
  size?: "sm" | "md";
  className?: string;
};

/**
 * The Receipt as a thumbnail button that opens the full-screen viewer. Its name says what it does
 * ("ดูรูปใบเสร็จเต็มจอ"); the small round glass lens in the corner shows it opens bigger. Straight
 * edges and an ink rule, like the Slip thumbnail, so a photo never reads as a card.
 */
export function ReceiptThumb({ src, alt, size = "md", className }: ReceiptThumbProps) {
  const t = useText("receipts", thReceipts);
  const safeSrc = safeReceiptSrc(src);
  return (
    <ReceiptViewer
      src={src}
      alt={alt}
      trigger={
        <button
          type="button"
          aria-label={t.field.view}
          className={cn(
            "relative block shrink-0 cursor-pointer border-2 border-ink bg-surface p-0",
            size === "sm" ? "h-[84px] w-16" : "h-32 w-24",
            className,
          )}
        >
          {safeSrc ? (
            // eslint-disable-next-line @next/next/no-img-element -- private, no-store image (dev-lead)
            <img src={safeSrc} alt="" className="block size-full object-cover object-top" />
          ) : (
            <span className="grid size-full place-items-center text-ink-muted">
              <Icon icon={ImageOff} />
            </span>
          )}
          <span aria-hidden="true" className="tp-glass absolute -right-2 -bottom-2 grid size-7 place-items-center rounded-full text-ink">
            <Icon icon={Maximize2} size={14} strokeWidth={2.5} />
          </span>
        </button>
      }
    />
  );
}
