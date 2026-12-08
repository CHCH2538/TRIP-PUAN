"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { Camera, Check, Lock, RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/tp/button";
import { Icon } from "@/components/tp/icon";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { Strings } from "@/strings";
import { ReceiptThumb } from "./receipt-viewer";
import { useText } from "@/strings/text";
import { receipts as thReceipts } from "@/strings/th/receipts";

export type ReceiptFieldStatus = "idle" | "uploading" | "failed";

export type ReceiptFieldProps = {
  /**
   * The Receipt already on the expense (edit): its image route or signed URL. A newly picked photo
   * shows over it, from the file itself. After `onRemove`, pass nothing.
   */
  src?: string;
  /**
   * dev-lead's upload of the last picked photo: `uploading` while it runs, `failed` when it did not
   * land (the photo stays, with a retry), `idle` otherwise (attached, or nothing picked).
   */
  status?: ReceiptFieldStatus;
  /** A photo was picked from the camera or the gallery. Compress and upload it here (dev-lead). */
  onPick: (file: File) => void;
  /** "ลองอีกครั้ง" after a failed upload: the same file again. Leave out and the field picks a new one. */
  onRetry?: (file: File) => void;
  /**
   * "เอารูปออก": drop the photo (and cancel an upload in flight). Leave out to offer no removal: an
   * attached Receipt can then only be replaced (SUC-21 has no detach).
   */
  onRemove?: () => void;
  /** Pool expense or Advance (needed to be complete), or Side expense ("ไม่ใส่ก็ได้"). */
  need: "pool" | "side";
  /** The expense's title so far, for the full-screen image's alt. */
  expenseTitle?: string;
  /** The server's message for the photo (ActionIssue path "receipt"); see receiptIssue(). */
  error?: ReactNode;
  className?: string;
};

/** The field message for a `receipt` issue code: too_big, not_image, anything else. */
export function receiptIssue(code: string, issues: Strings["receipts"]["field"]["issues"]): string {
  return code === "too_big" || code === "not_image" ? issues[code] : issues.other;
}

const objectUrl = (file: File) => (typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : null);

const errorLineClass =
  "m-0 flex items-start gap-1.5 bg-tomato px-2.5 py-1.5 text-[13px] leading-[1.4] font-semibold text-on-tomato";

/**
 * The Receipt photo in Add or Edit expense (S11), and anywhere else a Receipt is attached (SUC-21).
 * One plain file input (accept="image/*"), so the phone itself offers the camera or the gallery. The
 * picked photo shows at once from an object URL, revoked when it is replaced or the field goes.
 * Presentational: the parent uploads in `onPick` and reports back through `status`.
 */
export function ReceiptField({
  src,
  status = "idle",
  onPick,
  onRetry,
  onRemove,
  need,
  expenseTitle,
  error,
  className,
}: ReceiptFieldProps) {
  const t = useText("receipts", thReceipts);
  const inputRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const replaceRef = useRef<HTMLButtonElement>(null);
  const [picked, setPicked] = useState<{ file: File; url: string | null } | null>(null);
  const ids = { label: useId(), help: useId(), status: useId(), error: useId() };

  // Revoke the old preview when a new one replaces it, and when the field goes.
  const url = picked?.url ?? null;
  useEffect(() => {
    if (!url) return;
    return () => URL.revokeObjectURL(url);
  }, [url]);

  // After a pick or a removal the button that had focus is gone: focus its stand-in once it renders.
  const refocus = (ref: typeof addRef) => requestAnimationFrame(() => ref.current?.focus());

  const open = () => inputRef.current?.click();
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // so picking the same photo again still fires
    if (!file) return;
    const hadPhoto = Boolean(picked || src);
    setPicked({ file, url: objectUrl(file) });
    if (!hadPhoto) refocus(replaceRef);
    onPick(file);
  };
  const remove = () => {
    setPicked(null);
    refocus(addRef);
    onRemove?.();
  };
  const retry = () => {
    if (!picked || !onRetry) return open();
    // The retry button goes while the upload runs: keep focus on the row.
    refocus(replaceRef);
    onRetry(picked.file);
  };

  const shown = picked ? picked.url : (src ?? null);
  const hasPhoto = Boolean(picked || src);
  const uploading = status === "uploading" && hasPhoto;
  const failed = status === "failed" && hasPhoto;
  const describedBy = cn(ids.help, error ? ids.error : null) || undefined;
  const alt = format(t.viewer.alt, { title: expenseTitle?.trim() || t.section.title });

  return (
    <div className={cn("mt-4 grid gap-1.5", className)} role="group" aria-labelledby={ids.label}>
      <p id={ids.label} className="m-0 text-label">
        {need === "side" ? t.labelOptional : t.label}
      </p>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={onChange}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />

      {hasPhoto ? (
        <div className="flex items-start gap-3.5 border-2 border-ink px-3 py-3">
          <div className={cn("relative", uploading && "opacity-60")}>
            {shown ? (
              <ReceiptThumb src={shown} alt={alt} size="sm" />
            ) : (
              // jsdom and very old browsers have no object URLs: a plain tile instead of a broken image.
              <span aria-hidden="true" className="grid h-[84px] w-16 place-items-center border-2 border-ink bg-surface">
                <Icon icon={Camera} />
              </span>
            )}
          </div>
          <div className="grid min-w-0 flex-1 gap-2">
            <p
              id={ids.status}
              role="status"
              className="m-0 flex min-h-6 items-start gap-1.5 text-[14px] leading-[1.4] font-semibold"
            >
              {uploading ? (
                <span aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin rounded-full border-[2.5px] border-current border-r-transparent motion-reduce:animate-none" />
              ) : (
                <Icon icon={failed ? TriangleAlert : Check} size={18} className="shrink-0" />
              )}
              <span>
                {uploading ? t.field.uploading : failed ? t.field.failed : t.field.attached}
                {failed ? <span className="block text-small font-medium text-ink-muted">{t.field.failedBody}</span> : null}
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {failed ? (
                <Button size="sm" variant="secondary" icon={RotateCcw} onClick={retry}>
                  {t.field.retry}
                </Button>
              ) : null}
              <Button
                ref={replaceRef}
                size="sm"
                variant={failed ? "ghost" : "secondary"}
                icon={failed ? undefined : Camera}
                disabled={uploading}
                onClick={open}
                aria-describedby={describedBy}
              >
                {t.field.replace}
              </Button>
              {onRemove ? (
                <Button size="sm" variant="ghost" onClick={remove}>
                  {t.field.remove}
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <button
          ref={addRef}
          type="button"
          onClick={open}
          aria-describedby={describedBy}
          className={cn(
            "group/add flex min-h-[72px] w-full cursor-pointer items-center gap-3 border-2 border-dashed border-ink bg-transparent px-3.5 py-3 text-left text-ink",
          )}
        >
          <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-surface">
            <Icon icon={Camera} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] leading-[1.35] font-bold group-hover/add:underline group-hover/add:underline-offset-3">
              {t.field.add}
            </span>
            <span className="block text-small text-ink-muted">{t.field.addSub}</span>
          </span>
        </button>
      )}

      {error ? (
        <p id={ids.error} className={errorLineClass}>
          <Icon icon={TriangleAlert} size={16} className="mt-px shrink-0" />
          {error}
        </p>
      ) : null}

      <div id={ids.help} className="grid gap-1">
        {need === "pool" && !hasPhoto ? <p className="m-0 text-small text-ink-muted">{t.field.helpPool}</p> : null}
        <p className="m-0 flex items-start gap-1.5 text-small text-ink-muted">
          <Icon icon={Lock} size={14} className="mt-0.5 shrink-0" />
          {t.field.privacy}
        </p>
      </div>
    </div>
  );
}
