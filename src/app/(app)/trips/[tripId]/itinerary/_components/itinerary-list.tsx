"use client";

import { useActionState, useEffect, useOptimistic, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowDownToLine, ArrowUp, CalendarDays, Check, ListOrdered, Pencil, Plus } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Icon } from "@/components/tp/icon";
import { IconButton } from "@/components/tp/icon-button";
import { List } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import { buttonVariants } from "@/components/tp/button-variants";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import type { FormAction } from "../../collections/_components/types";
import { ResultBlock } from "../../pool-log/_components/day-group";
import {
  dayLabel,
  groupItinerary,
  itineraryDayAnchor,
  itineraryHref,
  itineraryOpenerId,
  moveItem,
  slotPosition,
  tripDays,
  type ItineraryEntry,
} from "./itinerary-order";
import { ItineraryRow } from "./itinerary-row";
import { useLocale, useText } from "@/strings/text";
import { itinerary as thItinerary } from "@/strings/th/itinerary";

export type ItineraryListProps = {
  /** Sent as each move form's hidden `tripId`. */
  tripId: string;
  /** The Trip's dates, "YYYY-MM-DD". Every day between them is listed, even an empty one. */
  startDate: string;
  endDate: string;
  /** "YYYY-MM-DD" in Bangkok, from the server: that day is marked วันนี้. */
  today: string;
  /** Every item in saved order. The list sorts each day itself (sortDay). */
  items: ItineraryEntry[];
  /** The Trip creator while the Trip is not Closed: add, edit, reorder. Everyone else reads. */
  canEdit: boolean;
  /** "/trips/<tripId>/itinerary". The sheets open on it (itineraryHref). */
  basePath: string;
  /**
   * Trip creator only. FormData: `tripId`, `itemId`, `direction` ("up" | "down"). The server moves the
   * item past its neighbour in the same slot (same day, same time or none: moveItem), and does
   * nothing at an end. `forbidden` for anyone but the Trip creator.
   */
  moveAction?: FormAction;
};

type Move = { itemId: string; direction: "up" | "down" };

function DayHead({
  id,
  label,
  date,
  isToday,
  addHref,
  addLabel,
}: {
  id: string;
  label: string;
  date: string;
  isToday: boolean;
  addHref?: string;
  addLabel?: string;
}) {
  const t = useText("itinerary", thItinerary);
  return (
    <div className="flex min-h-11 items-center gap-2.5">
      {/* วันนี้ is part of the heading, so heading navigation hears it too. */}
      <h2 id={id} className="m-0 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[16px] leading-[1.35] font-bold">
        <span>{label}</span>
        {isToday ? (
          <>
            {" "}
            <Pill variant="sun">{t.today}</Pill>
          </>
        ) : null}
      </h2>
      <span aria-hidden="true" className="h-0.5 min-w-4 flex-1 bg-ink" />
      {addHref ? (
        <Link
          id={itineraryOpenerId({ sheet: "new", date })}
          href={addHref}
          scroll={false}
          aria-label={addLabel}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 text-[14px] leading-[1.2] font-semibold underline decoration-2 underline-offset-4"
        >
          <Icon icon={Plus} size={18} />
          {t.addToDay}
        </Link>
      ) : null}
    </div>
  );
}

/**
 * The Itinerary screen's body, under the page's TopBar ("กำหนดการ"): every Trip day in order, today
 * marked, each day's items with a time first (earliest first), then the ones without a time in the
 * order the Trip creator set. Members read; the Trip creator adds, edits and reorders.
 */
export function ItineraryList({ tripId, startDate, endDate, today, items, canEdit, basePath, moveAction }: ItineraryListProps) {
  const locale = useLocale();
  const t = useText("itinerary", thItinerary);
  const [optimistic, applyMove] = useOptimistic<ItineraryEntry[], Move>(items, (list, move) => moveItem(list, move.itemId, move.direction));
  const [moved, setMoved] = useState<Move | null>(null);
  const [state, moveFormAction] = useActionState<ActionResult | null, FormData>(async (previous, formData) => {
    const move: Move = { itemId: String(formData.get("itemId")), direction: formData.get("direction") === "down" ? "down" : "up" };
    applyMove(move);
    return moveAction ? moveAction(previous, formData) : { ok: false, error: "forbidden" };
  }, null);
  const [reordering, setReordering] = useState(false);

  // The moved row re-renders in its new place: keep focus on the arrow that was pressed.
  useEffect(() => {
    if (!moved) return;
    document.getElementById(`itinerary-${moved.direction}-${moved.itemId}`)?.focus();
  }, [moved, optimistic]);

  const days = groupItinerary(optimistic, startDate, endDate);
  const dayCount = tripDays(startDate, endDate).length;
  const canMove = canEdit && Boolean(moveAction);
  const reorderable = canMove && optimistic.some((item) => (slotPosition(optimistic, item.itemId)?.count ?? 0) > 1);
  const ordering = reordering && reorderable;
  const showToday = today >= startDate && today <= endDate && today !== startDate;

  const movedItem = moved ? optimistic.find((i) => i.itemId === moved.itemId) : undefined;
  const movedSlot = movedItem ? slotPosition(optimistic, movedItem.itemId) : null;
  const announcement =
    movedItem && movedSlot && !(state && !state.ok)
      ? format(t.reorder.moved, { title: movedItem.title, position: movedSlot.position, count: movedSlot.count })
      : "";

  if (optimistic.length === 0) {
    return (
      <ResultBlock
        icon={CalendarDays}
        title={t.empty.title}
        body={canEdit ? t.empty.creator : t.empty.member}
        action={
          canEdit ? (
            <Link id={itineraryOpenerId({ sheet: "new" })} href={itineraryHref(basePath, { sheet: "new" })} scroll={false} className={buttonVariants()}>
              <Icon icon={Plus} />
              {t.empty.addFirst}
            </Link>
          ) : null
        }
      />
    );
  }

  const trailing = (item: ItineraryEntry) => {
    if (!canEdit) return undefined;
    if (!ordering) {
      return (
        <IconButton
          id={itineraryOpenerId({ sheet: "edit", itemId: item.itemId })}
          href={itineraryHref(basePath, { sheet: "edit", itemId: item.itemId })}
          scroll={false}
          icon={Pencil}
          label={format(t.edit, { title: item.title })}
        />
      );
    }
    const slot = slotPosition(optimistic, item.itemId);
    // Its time places it (the help line under the toggle says so): no arrows.
    if (!slot || slot.count < 2) return undefined;
    const arrow = (direction: "up" | "down", enabled: boolean) => (
      <IconButton
        id={`itinerary-${direction}-${item.itemId}`}
        type="submit"
        name="direction"
        value={direction}
        icon={direction === "up" ? ArrowUp : ArrowDown}
        label={format(direction === "up" ? t.reorder.up : t.reorder.down, { title: item.title })}
        // aria-disabled, not disabled: an arrow that just reached the end keeps focus.
        aria-disabled={enabled ? undefined : true}
        onClick={(event) => {
          if (!enabled) event.preventDefault();
          // Outside the action, so the announcement and the focus target update at once.
          else setMoved({ itemId: item.itemId, direction });
        }}
      />
    );
    return (
      <form action={moveFormAction} className="flex gap-2">
        <input type="hidden" name="tripId" value={tripId} />
        <input type="hidden" name="itemId" value={item.itemId} />
        {arrow("up", slot.position > 1)}
        {arrow("down", slot.position < slot.count)}
      </form>
    );
  };

  const failed = state?.ok === false;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="m-0 flex-1 text-small text-ink-muted">{format(t.meta, { days: dayCount, count: optimistic.length })}</p>
        {showToday ? (
          <a
            href={`#${itineraryDayAnchor(today)}`}
            className="inline-flex min-h-11 items-center gap-1 text-[14px] leading-[1.2] font-semibold underline decoration-2 underline-offset-4"
          >
            <Icon icon={ArrowDownToLine} size={18} />
            {t.jumpToday}
          </a>
        ) : null}
      </div>

      {canEdit ? (
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          {ordering ? null : (
            <Link
              id={itineraryOpenerId({ sheet: "new" })}
              href={itineraryHref(basePath, { sheet: "new" })}
              scroll={false}
              className={buttonVariants({ size: "sm" })}
            >
              <Icon icon={Plus} size={18} />
              {t.add}
            </Link>
          )}
          {reorderable ? (
            <button
              type="button"
              aria-pressed={ordering}
              onClick={() => setReordering((on) => !on)}
              className={cn(buttonVariants({ variant: "secondary", size: "sm" }), ordering && "border-ink bg-ink text-surface")}
            >
              <Icon icon={ordering ? Check : ListOrdered} size={18} />
              {t.reorder.toggle}
            </button>
          ) : null}
        </div>
      ) : null}
      {ordering ? <p className="m-0 mt-2 text-small text-ink-muted">{t.reorder.help}</p> : null}

      {failed ? (
        <Banner live="alert" title={state.error === "forbidden" ? t.forbidden : t.reorder.failed} className="mt-3" />
      ) : null}
      <p role="status" className="sr-only">
        {announcement}
      </p>

      {days.map((day) => {
        const label = dayLabel(day.date, day.dayNumber, t, locale);
        const headingId = `${itineraryDayAnchor(day.date)}-h`;
        return (
          <section
            key={day.date}
            id={itineraryDayAnchor(day.date)}
            aria-labelledby={headingId}
            className={cn("mt-space-5 scroll-mt-4", day.date === today && "border-l-4 border-sun pl-3")}
          >
            <DayHead
              id={headingId}
              label={label}
              date={day.date}
              isToday={day.date === today}
              addHref={canEdit && !ordering && day.dayNumber !== null ? itineraryHref(basePath, { sheet: "new", date: day.date }) : undefined}
              addLabel={format(t.addToDayLabel, { day: label })}
            />
            {day.items.length === 0 ? (
              <p className="m-0 border-b border-line py-3 text-[14px] leading-[1.5] text-ink-muted">{t.emptyDay}</p>
            ) : (
              <List>
                {day.items.map((item) => (
                  <ItineraryRow key={item.itemId} item={item} showMap={!ordering} trailing={trailing(item)} />
                ))}
              </List>
            )}
          </section>
        );
      })}
    </div>
  );
}
