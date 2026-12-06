import type { ReactNode } from "react";
import { format } from "@/strings/format";
import { cn } from "@/lib/utils";
import { tripStyle, type TripThemeProp } from "./trip-style";
import { useStrings } from "@/strings/use-strings";

export type ChatCardProps = {
  /** The Trip's stored colour key: "mint" or "mix-200-sod". */
  theme: TripThemeProp;
  tripName: string;
  /** The news: "เก็บเงินรอบที่ 1". */
  title: ReactNode;
  /** Key-value lines (ChatKV), a lead line, a big amount. */
  children?: ReactNode;
  /** The one button label ("จ่ายเลย"). The real card opens the LIFF screen. */
  action?: string;
  className?: string;
};

/**
 * A preview of a LINE Flex message from the Trip Puan bot. LINE draws cards on white, so the colours
 * are fixed in both themes: copy these values when building the real Flex JSON.
 */
export function ChatCard({ theme, tripName, title, children, action, className }: ChatCardProps) {
  return (
    <div
      className={cn(
        "w-full max-w-[268px] overflow-hidden rounded-[4px_18px_18px_18px] bg-white font-sans text-[#0A0F2C] shadow-[0_1px_2px_rgba(10,15,44,0.12)]",
        className,
      )}
      style={tripStyle(theme)}
    >
      <div className="relative overflow-hidden bg-trip px-4 py-3.5 text-on-trip">
        <span aria-hidden="true" className="absolute -top-6 -right-6 size-[84px] rounded-full bg-trip-accent" />
        <p className="relative z-10 m-0 text-[13px] leading-[1.4] font-semibold">
          {format(useStrings().tp.chatKicker, { trip: tripName })}
        </p>
        <p className="relative z-10 m-0 mt-0.5 text-[17px] leading-[1.3] font-bold">{title}</p>
      </div>
      <div className="px-4 pt-3 pb-4">
        {children}
        {action ? (
          <span className="mt-3 flex min-h-11 w-full items-center justify-center rounded-full bg-[#0A0F2C] px-4 text-[15px] font-bold text-white">
            {action}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** One key-value line in a chat card. */
export function ChatKV({ k, children }: { k: ReactNode; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-[#E6E1D6] py-1.5 text-[14px] leading-[1.4] font-medium last:border-b-0">
      <span className="text-[#4A4F66]">{k}</span>
      <span className="text-right font-bold">{children}</span>
    </div>
  );
}
