import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { Satang } from "@/domain/money";
import { cn } from "@/lib/utils";
import { Amount } from "./amount";
import { Icon } from "./icon";
import { liftOnPress } from "./lift";

type DueBlockContent = {
  /** The Collection's name: "เก็บเงินรอบที่ 1" (the Thai term for a Collection). */
  collection: ReactNode;
  /** The Collection's due date, as shown: "ภายใน 15 ม.ค." */
  due?: ReactNode;
  /** What the viewer owes this Collection, in integer satang. */
  satang: Satang;
  /** A status pill: what the viewer must do. */
  status: ReactNode;
  /** An extra line under the amount ("จ่ายไปแล้ว ฿5,000"). */
  note?: ReactNode;
};

export type DueBlockProps = DueBlockContent &
  (
    | ({ href?: undefined } & Omit<ComponentProps<"div">, "children">)
    /**
     * With an href the whole box is one link to the Collection, with a chevron, lifting and pressing like
     * a Trip tile (SUC-70). Its own text is its accessible name.
     */
    | ({ href: string } & Omit<ComponentProps<typeof Link>, "children" | "href">)
  );

const box = "relative mt-3 flex items-center justify-between gap-3 border-2 border-ink bg-surface-raised px-4 py-3.5";

/** One Collection from the viewer's side: its name, due date, my amount and my status. */
export function DueBlock({ collection, due, satang, status, note, className, ...props }: DueBlockProps) {
  const content = (
    <>
      <div className="min-w-0">
        <p className="m-0 text-small text-ink-muted">
          {collection}
          {/* The dot stays with the date, never alone at the end of a line (C-17). */}
          {due ? (
            <>
              {" "}
              <span className="whitespace-nowrap">· {due}</span>
            </>
          ) : null}
        </p>
        <Amount satang={satang} size="md" className="mt-0.5 block" />
        {note ? <p className="m-0 mt-1.5 text-[13px] leading-[1.3] font-medium text-ink-muted">{note}</p> : null}
      </div>
      <div className={cn("shrink-0", props.href !== undefined && "flex items-center gap-2")}>
        {status}
        {props.href !== undefined ? <Icon icon={ChevronRight} size={18} className="text-ink-muted" /> : null}
      </div>
    </>
  );
  if (props.href !== undefined) {
    return (
      <Link className={cn(box, "text-ink no-underline", liftOnPress, className)} {...props}>
        {content}
      </Link>
    );
  }
  return (
    <div className={cn(box, className)} {...props}>
      {content}
    </div>
  );
}
