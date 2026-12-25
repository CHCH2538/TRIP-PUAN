import "server-only";
import type { TablesDB } from "node-appwrite";
import { countdownOf } from "@/domain/countdown";
import { groupCollectionName } from "@/domain/group-disclosure";
import { listAmountRows, listCollectionRows, listMemberRows, listPaymentRows, standingOf } from "../data/collections";
import { acceptsSlips } from "../data/settlement";
import { listCollectionSlipRows, type SlipRow } from "../data/slips";
import { acceptsChanges, type TripRecord } from "../data/trips";
import { countdownCard } from "./cards/countdown";
import type { LineMessage } from "./client";
import type { AppLinks } from "./links";
import { tripThemeKey } from "./messages";

/**
 * SUC-116: the Countdown cards for one Trip's group, part of the 20:00 job (pool-digest.ts), which sends them
 * in the same push as the Pool digest: LINE counts people, not messages. One card for each Collection someone
 * sent a first Slip for in the 24 hours to 20:00, while someone is still left (src/domain/countdown.ts).
 *
 * Group rule (SUC-77): counts and the Collection's name only. A rejected Slip still counts as sent, so the
 * number never goes down. For the same reason a group's "ใครจ่ายแล้ว" reply doesn't count the Slips waiting,
 * and the reminder doesn't count who hasn't paid. Nothing about it is stored.
 */

/** A push takes at most 5 messages, and the Pool digest is one. */
export const MAX_COUNTDOWN_CARDS = 4;

type Window = { start: Date; end: Date };

/** `sent`: listSlipRowsSentIn's rows. The Collection due soonest first. Empty for a Trip that takes no Slips now. */
export async function countdownCards(
  deps: { db: TablesDB; links: AppLinks; countdownImageUrl: string },
  trip: TripRecord,
  sent: readonly SlipRow[],
  window: Window,
): Promise<LineMessage[]> {
  const { db } = deps;
  const collectionIds = new Set(sent.flatMap((s) => (s.tripId === trip.id && s.collectionId ? [s.collectionId] : [])));
  if (collectionIds.size === 0 || !acceptsChanges(trip) || !(await acceptsSlips(db, trip.id))) return [];
  const [members, collections] = await Promise.all([listMemberRows(db, trip.id), listCollectionRows(db, trip.id)]);
  const cards: LineMessage[] = [];
  for (const collection of collections.filter((c) => collectionIds.has(c.$id)).toSorted((a, b) => a.dueDate.localeCompare(b.dueDate) || a.number - b.number)) {
    const [amounts, payments, slips] = await Promise.all([
      listAmountRows(db, collection.$id),
      listPaymentRows(db, collection.$id),
      listCollectionSlipRows(db, collection.$id),
    ]);
    const own = new Map(amounts.map((a) => [a.memberId, a.amountSatang]));
    const countdown = countdownOf({
      members: members.map((m) => {
        const owedSatang = own.get(m.$id) ?? collection.amountSatang;
        return { memberId: m.$id, owedSatang, paidSatang: standingOf(owedSatang, payments.filter((p) => p.memberId === m.$id)).paidSatang };
      }),
      slips,
      window,
    });
    if (!countdown) continue;
    const name = groupCollectionName(collection.name, countdown.memberCount);
    cards.push(
      countdownCard({
        tripName: trip.name,
        themeKey: tripThemeKey(trip.look),
        collectionNumber: collection.number,
        ...(name ? { collectionName: name } : {}),
        countdown,
        imageUrl: deps.countdownImageUrl,
        appUrl: deps.links.collection(trip.id, collection.$id),
      }),
    );
    if (cards.length === MAX_COUNTDOWN_CARDS) break;
  }
  return cards;
}
