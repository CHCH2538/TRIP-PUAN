// Celebration cards (SUC-45). The bot pushes one into the Trip's linked LINE group when a Collection
// becomes fully paid, or the bigger "all paid" card when every Collection is. When the push quota is
// used up, the Money holder shares the same card with shareTargetPicker, so the words never say who
// sent it. Owner pick, 5 Dec 2026: card A (Flex shapes) for one Collection, card C (stamped pass,
// APNG) for all of them. Group rule: the Collection name, "ครบ N คน", the round count and the Pool
// total only. Never a Balance, never one Member's amount, never the Trip name (it may name a place).
import type { Strings } from "@/strings";

export const botCelebration = {
  collection: {
    /** Big words in the shapes hero. */
    hero: "All paid",
    label: "Collection complete",
    body: "Everyone has paid. Thanks, all!",
    paidLabel: "Paid",
    paidValue: "All {count}",
    alt: "{collection} is fully paid. All {count} {count|person|people} paid.",
  },
  all: {
    label: "Every Collection paid",
    title: "The Pool wallet is complete",
    body: "Everyone has paid every Collection. Thanks for chipping in!",
    roundsLabel: "Collected",
    roundsValue: "{rounds} {rounds|Collection|Collections} · all {count}",
    alt: "Every Collection is fully paid: {rounds} {rounds|Collection|Collections}, all {count} {count|person|people} paid",
  },
  open: "Open in app",
} as const satisfies Strings["botCelebration"];
