import Link from "next/link";
import type { ReactNode } from "react";
import { Check, ChevronRight, Clock, Plus, Wallet, X } from "lucide-react";
import { Avatar, DueBlock, Icon, Pill, Reason, Section, Sticker, buttonVariants, liftOnPress } from "@/components/tp";
import { formatBaht } from "@/domain/money";
import { formatDate } from "@/domain/dates";
import { cn } from "@/lib/utils";
import { format, getStrings } from "@/strings";
import { leftPayNote } from "../../_components/left-pill";
import type { HomeCollection, WhoPaidMember } from "./types";
import { useLocale, useStrings } from "@/strings/use-strings";

export type CollectionDuesProps = {
  /** Sorted by dueDate. Empty shows the no-Collection state. */
  collections: HomeCollection[];
  moneyHolderName: string;
  /**
   * Trip creator or Money holder: the empty state offers "เริ่มเก็บเงิน" and "ชวนเพื่อน"; once there is a
   * Collection, the section head links to "เก็บเงินรอบใหม่".
   */
  canCreateCollection: boolean;
  newCollectionHref: string;
  inviteHref: string;
  /**
   * What an empty list means. "start" (default): no Collection yet, so the empty state with
   * "เริ่มเก็บเงิน". "allPaid": every Collection is paid, so the head (with its new-Collection link)
   * over one muted line. Only for a viewer who can create a Collection.
   */
  empty?: "start" | "allPaid";
  /**
   * SUC-26: the viewer is a Left member. Their statuses stay, with no pay or new-Slip action: the
   * server refuses their Slips, and the Money holder records what they pay.
   */
  viewOnly?: boolean;
};

type Strings = ReturnType<typeof getStrings>["tripHome"];

/** The Collection the who-paid grid follows: the first with Members still to pay, else the last. */
export function focusCollection(collections: HomeCollection[]): HomeCollection | undefined {
  return collections.find((c) => c.paidCount < c.memberCount) ?? collections.at(-1);
}

/** What the viewer can do now: pay, pay the rest, or send a new Slip. Waiting, paid and exempt have no action. */
function hasAction(c: HomeCollection): boolean {
  return c.viewer.status === "unpaid" || c.viewer.status === "partial";
}

const noteRow = (icon: typeof Check, text: ReactNode) => (
  <span className="inline-flex items-start gap-1.5">
    <Icon icon={icon} size={16} className="mt-px shrink-0" />
    <span>{text}</span>
  </span>
);

function Due({ c, primary, viewOnly, holder, t }: { c: HomeCollection; primary: boolean; viewOnly: boolean; holder: string; t: Strings }) {
  const locale = useLocale();
  const strings = useStrings();
  const s = t.collections;
  const v = c.viewer;
  const due = format(s.due, { date: formatDate(c.dueDate, locale) });
  const owes = formatBaht(v.remainingSatang);
  // SUC-26: a Left member sends no Slip; where the pay action would be, they're told who records it.
  const payNote = viewOnly ? leftPayNote(holder, strings.leftMember) : null;

  let status: ReactNode = null;
  let note: ReactNode = null;
  let after: ReactNode = null;
  let action: { label: string; href: string } | null = null;

  switch (v.status) {
    case "unpaid":
      if (v.rejection) {
        status = (
          <Pill variant="alert" icon={X}>
            {s.pill.rejected}
          </Pill>
        );
        // As S10: someone other than the Money holder now (or who has left) is named as such; with no
        // name known, nobody is named.
        const by = v.rejection.byName.trim();
        const slipT = strings.slip;
        const heading = !by ? slipT.reasonNoName : by === holder ? undefined : format(slipT.reasonFromEarlier, { name: by });
        after = <Reason name={by} heading={heading} text={v.rejection.reason} className="mt-3" />;
        action = { label: s.resend, href: c.slipHref ?? c.payHref };
      } else {
        status = c.isOverdue ? (
          <Pill variant="alert">{s.pill.overdue}</Pill>
        ) : (
          <Pill variant="unpaid">{s.pill.unpaid}</Pill>
        );
        action = {
          label: c.isEarly
            ? format(s.payEarly, { number: c.collectionNumber, amount: owes })
            : format(s.pay, { amount: owes }),
          href: c.payHref,
        };
      }
      break;
    case "partial":
      status = <Pill variant={c.isOverdue ? "alert" : "unpaid"}>{format(s.pill.left, { amount: owes })}</Pill>;
      note = format(s.note.partial, { amount: formatBaht(v.paidSatang) });
      action = { label: format(s.payRest, { amount: owes }), href: c.payHref };
      break;
    case "waiting":
      status = <Pill variant="wait">{s.pill.waiting}</Pill>;
      note = noteRow(
        Clock,
        format(s.note.waiting, { date: v.slipSentOn ? formatDate(v.slipSentOn, locale) : "", holder }).replace(/\s+·/, " ·"),
      );
      break;
    case "paid": {
      status = <Pill variant="paid">{s.pill.paid}</Pill>;
      const date = v.confirmedOn ? formatDate(v.confirmedOn, locale) : "";
      const who = v.confirmedByName ?? holder;
      const line = v.paidVia === "manual" ? format(s.note.manual, { name: who, date }) : format(s.note.slip, { name: who, date });
      const over = v.paidSatang - v.owedSatang;
      note = (
        <>
          {noteRow(Check, line.trim())}
          {over > 0 ? <span className="block">{format(s.note.over, { amount: formatBaht(over) })}</span> : null}
        </>
      );
      break;
    }
    case "exempt":
      break;
  }

  // The box is the one link to the Collection (SUC-70); this line is plain text. Its words ride on the box
  // link as sr-only text, so screen readers hear them once, on the link.
  const paidCount = format(s.paidCount, { paid: c.paidCount, count: c.memberCount });
  const paidCountOnLink = <span className="sr-only"> · {paidCount}</span>;
  const count = (
    <p aria-hidden="true" className="m-0 mt-1 flex min-h-11 items-center text-[14px] leading-[1.4] font-medium">
      {paidCount}
    </p>
  );

  if (v.status === "exempt") {
    return (
      <li>
        <Link
          href={c.detailHref}
          className={cn(
            "mt-3 flex min-h-[60px] items-center gap-2 border-2 border-dashed border-ink px-4 py-3 text-ink no-underline",
            liftOnPress,
          )}
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="text-small text-ink-muted">
              {c.name} · {due}
            </span>
            {/* A space for the link's accessible name; flex ignores it in the layout. */}{" "}
            <span className="text-[14px] leading-[1.3] font-semibold">
              {s.exempt}
              {paidCountOnLink}
            </span>
          </span>
          <Icon icon={ChevronRight} size={18} className="text-ink-muted" />
        </Link>
        {count}
      </li>
    );
  }

  return (
    <li>
      <DueBlock
        href={c.detailHref}
        collection={c.name}
        due={<span className="whitespace-nowrap">{due}</span>}
        satang={v.owedSatang}
        status={
          <>
            {status}
            {paidCountOnLink}
          </>
        }
        note={note}
      />
      {after}
      {viewOnly && hasAction(c) && payNote ? (
        <p className="m-0 mt-3 text-[13px] leading-[1.3] font-medium text-ink-muted">{noteRow(Wallet, payNote)}</p>
      ) : null}
      {action && !viewOnly ? (
        <Link
          href={action.href}
          className={cn(
            "mt-3",
            // The primary's 6px offset block needs room before the count line below it.
            primary ? cn(buttonVariants({ block: true }), "mb-space-2") : buttonVariants({ variant: "secondary", size: "sm" }),
          )}
        >
          {action.label}
        </Link>
      ) : null}
      {count}
    </li>
  );
}

function WhoPaid({ c, t }: { c: HomeCollection; t: Strings }) {
  const w = t.whoPaid;
  const status = (m: WhoPaidMember) =>
    m.status === "paid" ? w.status.paid : m.status === "waiting" ? w.status.waiting : m.status === "partial" ? w.status.partial : w.status.unpaid;
  const members = c.members.filter((m) => m.status !== "exempt");
  return (
    <Section title={format(w.title, { name: c.name })} link={{ href: c.detailHref, label: w.all }}>
      <p className="m-0 mt-1 text-small text-ink-muted">{format(w.count, { paid: c.paidCount, count: c.memberCount })}</p>
      <ul
        className={cn(
          "m-0 mt-3 grid list-none gap-x-1 gap-y-3 p-0 text-center",
          members.length <= 6 ? "grid-cols-6" : "grid-cols-5",
        )}
      >
        {members.map((m) => (
          <li key={m.memberId} className="grid min-w-0 justify-items-center gap-1.5 text-[13px] leading-[1.25] font-semibold">
            <Avatar name={m.displayName} status={m.status === "paid" ? "paid" : "unpaid"} />
            {/* Only the name is clamped to two lines: the status line under it always shows whole. */}
            <span className="max-w-full">
              <span className="line-clamp-2 [overflow-wrap:anywhere]">
                {m.isViewer ? format(w.viewer, { name: m.displayName }) : m.displayName}
              </span>
              {m.status === "waiting" ? (
                <span className="block font-medium text-ink-muted">{w.waiting}</span>
              ) : m.status === "partial" ? (
                // The cell shows the short word; the full term stays the accessible name.
                <span className="block font-medium text-ink-muted">
                  <span aria-hidden="true">{w.partial}</span>
                  <span className="sr-only"> {w.status.partial}</span>
                </span>
              ) : (
                <span className="sr-only"> {status(m)}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Empty({
  canCreate,
  newCollectionHref,
  inviteHref,
  t,
}: {
  canCreate: boolean;
  newCollectionHref: string;
  inviteHref: string;
  t: Strings;
}) {
  const e = t.collections.empty;
  return (
    <section aria-labelledby="dues-empty" className="mt-space-6 grid justify-items-center text-center">
      <Sticker id="money_with_wings" size={96} />
      <h2 id="dues-empty" className="m-0 mt-3 text-[19px] leading-[1.35] font-bold">
        {e.title}
      </h2>
      <p className="m-0 mt-1.5 max-w-[32ch] text-[15px] leading-[1.5] text-ink-muted">{canCreate ? e.body : e.wait}</p>
      {canCreate ? (
        <div className="mt-5 grid w-full gap-space-4">
          <Link href={newCollectionHref} className={buttonVariants({ block: true })}>
            {e.start}
          </Link>
          <Link href={inviteHref} className={buttonVariants({ variant: "secondary", block: true })}>
            {e.invite}
          </Link>
        </div>
      ) : null}
    </section>
  );
}

/**
 * S06a (decision 6): every Collection is a DueBlock with my amount, my status and its own action, so a
 * later Collection can be paid early. Under each, how many have paid; then a who-paid grid for the
 * Collection that is due first.
 */
export function CollectionDues({
  collections,
  moneyHolderName,
  canCreateCollection,
  newCollectionHref,
  inviteHref,
  empty = "start",
  viewOnly = false,
}: CollectionDuesProps) {
  const t = useStrings().tripHome;
  const newLink = canCreateCollection ? { href: newCollectionHref, label: t.collections.newRound, icon: Plus, named: true } : undefined;
  if (collections.length === 0 && empty === "allPaid") {
    return (
      <Section title={t.collections.title} link={newLink}>
        <p className="m-0 mt-1 text-[15px] leading-[1.5] text-ink-muted">{t.collections.allPaid}</p>
      </Section>
    );
  }
  if (collections.length === 0) {
    return <Empty canCreate={canCreateCollection} newCollectionHref={newCollectionHref} inviteHref={inviteHref} t={t} />;
  }
  // One primary per screen: the first Collection the viewer can act on that is due now. Paying a later
  // Collection early stays secondary, even when nothing else is left to do (decision 6).
  const primaryId = viewOnly ? undefined : collections.find((c) => hasAction(c) && !c.isEarly)?.collectionId;
  const focus = focusCollection(collections);
  return (
    <>
      <Section title={t.collections.title} link={newLink}>
        <ul className="m-0 list-none p-0">
          {collections.map((c) => (
            <Due key={c.collectionId} c={c} primary={c.collectionId === primaryId} viewOnly={viewOnly} holder={moneyHolderName} t={t} />
          ))}
        </ul>
      </Section>
      {focus ? <WhoPaid c={focus} t={t} /> : null}
    </>
  );
}
