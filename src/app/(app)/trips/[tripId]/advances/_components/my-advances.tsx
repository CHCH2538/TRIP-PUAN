// No hooks: the Trip home and the list page render these on the server.
import Link from "next/link";
import { Plus } from "lucide-react";
import { Icon, List, Section, TopBar, buttonVariants } from "@/components/tp";
import { useStrings } from "@/strings/use-strings";
import { AdvanceRow } from "./advance-row";
import type { AdvanceRowData, AdvanceState } from "./types";

/** What needs the payer first: a rejection to fix, then what waits, then what the Pool wallet owes. */
const NEED: Record<AdvanceState, number> = { rejected: 0, pending: 1, approved: 2, partlyPaidBack: 2, paidBack: 3 };

/** The viewer's own Advances, most in need first; a stable sort keeps the server's order (newest first) within each. */
export function byNeed<T extends Pick<AdvanceRowData, "state">>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => NEED[a.state] - NEED[b.state]);
}

/** How many rows the Trip home section shows before "ดูทั้งหมด". */
export const MY_ADVANCES_HOME_LIMIT = 3;

export type MyAdvancesSectionProps = {
  /** Every Advance the viewer paid, newest first, any state. The section orders them by need and shows 3. */
  rows: AdvanceRowData[];
  /** The Advance detail. */
  hrefFor: (advanceId: string) => string;
  /** The full list: shown in the head while there are more than 3. */
  listHref?: string;
  /** Any Member while the Trip is open and not archived: the Advance sheet. Leave out otherwise. */
  addHref?: string;
};

/**
 * SUC-22: the Trip home's "สำรองจ่ายของฉัน" section (pass it as TripHome's `myAdvancesSlot`). It is
 * every Member's way in to record an Advance, and the payer's way back to theirs: a rejection to fix,
 * one still waiting, what the Pool wallet owes them. Renders nothing on a Closed Trip with none.
 */
export function MyAdvancesSection({ rows, hrefFor, listHref, addHref }: MyAdvancesSectionProps) {
  const t = useStrings().advances.mine;
  if (rows.length === 0 && !addHref) return null;
  const shown = byNeed(rows).slice(0, MY_ADVANCES_HOME_LIMIT);
  const more = rows.length > MY_ADVANCES_HOME_LIMIT && listHref ? { href: listHref, label: t.all } : undefined;
  return (
    <Section title={t.title} link={more}>
      {rows.length === 0 ? (
        <p className="m-0 mt-3 text-[15px] leading-[1.5] text-ink-muted">{t.empty}</p>
      ) : (
        <List>
          {shown.map((row) => (
            <AdvanceRow key={row.advanceId} advance={row} href={hrefFor(row.advanceId)} />
          ))}
        </List>
      )}
      {addHref ? <AddLink href={addHref} /> : null}
    </Section>
  );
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
