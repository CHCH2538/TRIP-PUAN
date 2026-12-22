import { CalendarDays, Home, ReceiptText, Users, Wallet } from "lucide-react";
import { TabBar, type TabItem } from "@/components/tp/tab-bar";
import { format } from "@/strings/format";
import type { HomePhase } from "./types";
import { useStrings } from "@/strings/use-strings";

export type TripTab = "mine" | "pool" | "plan" | "members";

type Labels = Record<TripTab, string>;

/** What waits on the viewer's own answer: ของฉัน (Slips, Advances) and สมาชิก (claims, a Money holder request). */
export type TabBadges = { mine?: number; members?: number };
type CountLabels = Partial<Record<keyof TabBadges, string>>;

/**
 * The Trip's tabs, in order: ของฉัน, กองกลาง, แผน, สมาชิก. แผน (the Itinerary) is for Pre-trip and Trip; once
 * the Settlement is on its way (Settling, Closed) the bar has three. A badge counts only what waits on the
 * viewer, sits on ของฉัน or สมาชิก only, and never shows in the Closed phase. `countLabels` are the
 * screen-reader formats, each with a {count}.
 */
export function tripTabItems({
  tripId,
  phase,
  current,
  badges,
  labels,
  countLabels = {},
  isNoPool = false,
}: {
  tripId: string;
  phase: HomePhase;
  current: TripTab;
  badges?: TabBadges;
  labels: Labels;
  countLabels?: CountLabels;
  /** SUC-113: รายจ่าย stands where กองกลาง would. */
  isNoPool?: boolean;
}): TabItem[] {
  const home = `/trips/${encodeURIComponent(tripId)}`;
  const withPlan = phase === "pre-trip" || phase === "trip";
  const tabs: Array<{ tab: TripTab; href: string; icon: TabItem["icon"] }> = [
    { tab: "mine", href: home, icon: Home },
    isNoPool ? { tab: "pool", href: `${home}/side-expenses`, icon: ReceiptText } : { tab: "pool", href: `${home}/pool-log`, icon: Wallet },
    ...(withPlan ? [{ tab: "plan" as const, href: `${home}/itinerary`, icon: CalendarDays }] : []),
    { tab: "members", href: `${home}/members`, icon: Users },
  ];
  return tabs.map(({ tab, href, icon }) => {
    const badged = tab === "mine" || tab === "members";
    const count = badged && phase !== "closed" ? badges?.[tab] : undefined;
    const countLabel = badged ? countLabels[tab] : undefined;
    return {
      href,
      label: labels[tab],
      icon,
      current: tab === current,
      ...(count ? { count } : {}),
      ...(count && countLabel ? { countLabel: format(countLabel, { count }) } : {}),
    };
  });
}

/** The Trip's bottom bar, floating above the safe area. The screen pads its end (pb-28) so nothing hides behind it. */
export function TripTabs({ tripId, phase, current, badges, isNoPool }: { tripId: string; phase: HomePhase; current: TripTab; badges?: TabBadges; isNoPool?: boolean }) {
  const strings = useStrings();
  const labels = isNoPool ? { ...strings.tripHome.tabs, pool: strings.noPool.spending.tab } : strings.tripHome.tabs;
  const countLabels = { mine: strings.tp.pendingCount, members: strings.tp.waitingForYou };
  return (
    <TabBar
      className="fixed inset-x-0 bottom-[calc(var(--tab-bar-gap)+env(safe-area-inset-bottom))] z-20 mx-auto w-[min(398px,calc(100%-32px))]"
      items={tripTabItems({ tripId, phase, current, badges, labels, countLabels, isNoPool })}
    />
  );
}
