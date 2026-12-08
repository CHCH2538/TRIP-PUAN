import type { ComponentProps } from "react";
import { format } from "@/strings/format";
import { cn } from "@/lib/utils";
import { Avatar, type AvatarHead } from "./avatar";
import { useText } from "@/strings/text";
import { tp as thTp } from "@/strings/th/tp";

export type ReasonProps = Omit<ComponentProps<"div">, "children"> & {
  /** The Money holder who wrote it. Blank when nobody is known: then no avatar is drawn. */
  name: string;
  head?: AvatarHead;
  /** Their words, shown as written. */
  text: string;
  /** Overrides the "เหตุผลจาก<name> (คนถือเงิน)" line. */
  heading?: string;
};

/** Why a Slip or expense was rejected, in the Money holder's own words. */
export function Reason({ name, head, text, heading, className, ...props }: ReasonProps) {
  // A blank name would draw a faceless avatar for nobody; leave the space to the words instead.
  const hasName = name.trim() !== "";
  const t = useText("tp", thTp);
  return (
    <div
      className={cn(
        "mt-[18px] grid items-start gap-x-3 gap-y-1 border-2 border-ink bg-surface-raised p-3.5 text-left",
        hasName ? "grid-cols-[auto_1fr]" : "grid-cols-1",
        className,
      )}
      {...props}
    >
      {hasName ? <Avatar name={name} head={head} size="sm" className="row-span-2" /> : null}
      <p className="m-0 text-[14px] leading-[1.4] font-bold">
        {heading ?? format(t.reasonFrom, { name })}
      </p>
      <p className="m-0 text-[15px] leading-[1.5] font-medium [overflow-wrap:anywhere]">“{text}”</p>
    </div>
  );
}
