"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "@/components/tp/icon-button";
import { format } from "@/strings/format";
import { useText } from "@/strings/text";
import { paidSlip as thPaidSlip } from "@/strings/th/paid-slip";
import { ReceiptViewer } from "../expenses/_components/receipt-viewer";

/** SlipEye's full-screen Slip (SUC-117). Mounted only while open, so it always starts on the newest. */
export function SlipEyeViewer({ srcs, name, onClose }: { /** Newest first, at least one, already checked. */ srcs: readonly string[]; name: string; onClose: () => void }) {
  const t = useText("paidSlip", thPaidSlip);
  const [at, setAt] = useState(0);
  return (
    <ReceiptViewer
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      src={srcs[at]!}
      alt={format(t.alt, { name })}
      labels={t.viewer}
      controls={
        srcs.length > 1 ? (
          <div className="mb-3 flex items-center justify-between">
            <IconButton icon={ChevronLeft} label={t.newer} disabled={at === 0} onClick={() => setAt(at - 1)} />
            <p role="status" className="m-0 text-[14px] leading-[1.4] font-semibold">
              {format(t.count, { n: at + 1, total: srcs.length })}
            </p>
            <IconButton icon={ChevronRight} label={t.older} disabled={at === srcs.length - 1} onClick={() => setAt(at + 1)} />
          </div>
        ) : null
      }
    />
  );
}
