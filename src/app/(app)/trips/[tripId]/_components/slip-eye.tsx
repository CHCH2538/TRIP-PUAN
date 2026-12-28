"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Eye } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { usePreloadWhenIdle } from "@/lib/preload-when-idle";
import { format } from "@/strings/format";
import { useText } from "@/strings/text";
import { paidSlip as thPaidSlip } from "@/strings/th/paid-slip";
import { safeSlipSrc } from "../collections/[collectionId]/slip/_components/safe-slip-src";

// The full-screen viewer (Radix Dialog) loads apart from the page, once it is idle or on the first tap (SUC-107).
const SlipEyeViewer = dynamic(() => import("./slip-eye-viewer").then((m) => m.SlipEyeViewer));
const loaders = [() => import("./slip-eye-viewer")];

/**
 * SUC-117: the eye at the end of a paid row. It opens the confirmed Slip full screen, in the viewer Approvals
 * uses. The page passes only Slips this viewer may open (listConfirmedSlipsFor) and the image route checks again;
 * a src safeSlipSrc refuses is dropped, and with none left there is no eye. A 36px ring with a 44px tap area.
 */
export function SlipEye({ srcs, name }: { /** Newest first; more than one when a Member paid in parts. */ srcs: readonly string[]; name: string }) {
  const t = useText("paidSlip", thPaidSlip);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  usePreloadWhenIdle(loaders);
  // The viewer has no trigger of its own to hand focus back to, so the eye takes it once the viewer is gone.
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const safe = srcs.flatMap((src) => safeSlipSrc(src) ?? []);
  if (safe.length === 0) return null;
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-label={format(t.view, { name })}
        onClick={() => setOpen(true)}
        className="relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border-2 border-ink bg-transparent p-0 text-ink after:absolute after:-inset-1.5 after:content-[''] active:bg-[color-mix(in_srgb,var(--ink)_10%,transparent)]"
      >
        <Icon icon={Eye} size={19} />
      </button>
      {open ? <SlipEyeViewer srcs={safe} name={name} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
