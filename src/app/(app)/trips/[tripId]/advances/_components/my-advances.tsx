// No hooks: the Trip home and the list page render these on the server.
import Link from "next/link";
import { Plus } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { List } from "@/components/tp/list-row";
import { TopBar } from "@/components/tp/top-bar";
import { buttonVariants } from "@/components/tp/button-variants";
import { useStrings } from "@/strings/use-strings";
import { AdvanceRow } from "./advance-row";
import type { AdvanceRowData, AdvanceState } from "./types";

/** What needs the payer first: a rejection to fix, then what waits, then what the Pool wallet owes. */
const NEED: Record<AdvanceState, number> = { rejected: 0, pending: 1, approved: 2, partlyPaidBack: 2, paidBack: 3 };

/** The viewer's own Advances, most in need first; a stable sort keeps the server's order (newest first) within each. */
export function byNeed<T extends Pick<AdvanceRowData, "state">>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => NEED[a.state] - NEED[b.state]);
}

export type MyAdvancesScreenProps = {
  /** Every Advance the viewer paid, newest first, any state. */
  rows: AdvanceRowData[];
  hrefFor: (advanceId: string) => string;
  backHref: string;
  /** As the section's. */
  addHref?: string;
};

/** The full list behind "ดูทั้งหมด": the same rows, most in need first. */
export function MyAdvancesScreen({ rows, hrefFor, backHref, addHref }: MyAdvancesScreenProps) {
  const t = useStrings().advances.mine;
  return (
    <div>
      <TopBar title={t.title} backHref={backHref} />
      {rows.length === 0 ? (
        <p className="m-0 mt-3 text-[15px] leading-[1.5] text-ink-muted">{addHref ? t.empty : t.emptyClosed}</p>
      ) : (
        <List>
          {byNeed(rows).map((row) => (
            <AdvanceRow key={row.advanceId} advance={row} href={hrefFor(row.advanceId)} />
          ))}
        </List>
      )}
      {addHref ? <AddLink href={addHref} /> : null}
    </div>
  );
}

function AddLink({ href }: { href: string }) {
  const t = useStrings().advances.mine;
  return (
    <p className="m-0 mt-3">
      <Link href={href} scroll={false} className={buttonVariants({ variant: "secondary", size: "sm" })}>
        <Icon icon={Plus} />
        <span>{t.add}</span>
      </Link>
    </p>
  );
}
