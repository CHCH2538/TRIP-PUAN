"use client";

import { Maximize2 } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { ReceiptViewer } from "../../expenses/_components/receipt-viewer";
import { SlipThumb } from "../../collections/[collectionId]/slip/_components/slip-result";
import { safeSlipSrc } from "../../collections/[collectionId]/slip/_components/safe-slip-src";
import { useText } from "@/strings/text";
import { approvals as thApprovals } from "@/strings/th/approvals";

/**
 * SUC-75: the Slip in Approvals as a button that opens it full screen, so the Money holder can check
 * it against their bank app. Built like ReceiptThumb: the Slip thumbnail with the round glass lens in
 * the corner. The full-size picture is the same `src` as the thumbnail (the authed, no-store image
 * route), so who may see it does not change. A src safeSlipSrc refuses renders nothing, as SlipThumb.
 */
export function SlipZoom({ src, alt, size = "md" }: { src: string; alt: string; size?: "sm" | "md" }) {
  const t = useText("approvals", thApprovals).slipViewer;
  const safeSrc = safeSlipSrc(src);
  if (safeSrc === null) return null;
  return (
    <ReceiptViewer
      src={safeSrc}
      alt={alt}
      labels={t}
      trigger={
        <button type="button" aria-label={t.view} className="relative block shrink-0 cursor-pointer border-0 bg-transparent p-0">
          <SlipThumb src={safeSrc} alt={alt} size={size} />
          <span aria-hidden="true" className="tp-glass absolute -right-2 -bottom-2 grid size-7 place-items-center rounded-full text-ink">
            <Icon icon={Maximize2} size={14} strokeWidth={2.5} />
          </span>
        </button>
      }
    />
  );
}
