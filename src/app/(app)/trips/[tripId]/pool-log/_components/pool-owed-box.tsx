import { ReceiptText } from "lucide-react";
import { Amount, Icon } from "@/components/tp";
import { cn } from "@/lib/utils";
import { format } from "@/strings";
import { memberName } from "./pool-log-list";
import type { PoolOwedBox } from "./types";
import { useStrings } from "@/strings/use-strings";

/**
 * SUC-84 (ADR 0009 section 2): "กองกลางติดเงิน{name}", one box per Member the Pool wallet owes for their
 * own-money costs. It names the Member who paid, never the role, so it still names them after the role
 * has moved on. A second line says plainly how many of those costs have no Receipt. Every Member sees
 * it; it has no button yet (taking the money back is the next step).
 */
export function PoolOwed({ owed, className }: { owed: PoolOwedBox[]; className?: string }) {
  const t = useStrings().poolLog;
  if (owed.length === 0) return null;
  return (
    <ul className={cn("m-0 grid list-none gap-2 p-0", className)}>
      {owed.map((box) => (
        <li key={box.member.memberId} className="border-l-4 border-sun bg-surface px-3 py-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="m-0 text-[15px] leading-[1.35] font-semibold [overflow-wrap:anywhere]">
                {format(t.owed.title, { name: memberName(box.member, t) })}
              </p>
              <p className="m-0 text-small text-ink-muted">
                {format(t.owed.costs, { count: box.costCount })}
                {box.isHolder ? "" : ` · ${t.owed.notHolder}`}
              </p>
              {box.noReceiptCount > 0 ? (
                <p className="m-0 mt-1 flex items-center gap-1.5 text-[14px] leading-[1.35] font-semibold">
                  <Icon icon={ReceiptText} size={16} />
                  {format(t.owed.noReceipt, { count: box.noReceiptCount })}
                </p>
              ) : null}
            </div>
            <Amount satang={box.satang} size="sm" />
          </div>
        </li>
      ))}
    </ul>
  );
}
