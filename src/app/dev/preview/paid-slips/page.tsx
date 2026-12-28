import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CollectionDetail } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/collection-detail";
import type { CollectionMemberRow } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/types";
import { PoolLogList } from "@/app/(app)/trips/[tripId]/pool-log/_components/pool-log-list";
import type { PoolLogRowEntry } from "@/app/(app)/trips/[tripId]/pool-log/_components/types";
import { TopBar } from "@/components/tp/top-bar";
import { tripStyle } from "@/components/tp/trip-style";
import { mayOpenSlip } from "@/domain/slips";
import { getLocale, getRequestStrings } from "@/server/locale";
import { format } from "@/strings";
import { collections as thCollections } from "@/strings/th/collections";
import demoSlip from "../demo-slip.jpg";
import { isPreviewEnabled } from "../enabled";

export const metadata: Metadata = { title: "Slips on paid rows preview", robots: { index: false, follow: false } };

const enabled = isPreviewEnabled({
  NODE_ENV: process.env.NODE_ENV,
  VERCEL_ENV: process.env.VERCEL_ENV,
  NEXT_PUBLIC_SHOW_PREVIEW: process.env.NEXT_PUBLIC_SHOW_PREVIEW,
});

/** Who is looking: `?as=holder` (every Slip), `sender` (their own only), `creator` or `member` (none). */
const VIEWERS = { holder: "m4", sender: "m1", creator: "m3", member: "m5" } as const;
const HOLDER = VIEWERS.holder;
/** Made-up people. นุ่น paid in two parts; the long name shows the wrap; กาย paid in cash. */
const NAMES = {
  th: { m1: "นุ่น", m2: "ณัฐธิดาภรณ์", m3: "ต้น", m4: "แพร", m5: "กาย", expense: "ราเมน", food: "อาหาร" },
  en: { m1: "Noon", m2: "Natthathidaporn", m3: "Ton", m4: "Prae", m5: "Guy", expense: "Ramen", food: "Food" },
};
type Id = "m1" | "m2" | "m3" | "m4" | "m5";
const PAID: Array<{ id: string; who: Id; at: string; satang: number; cash?: boolean }> = [
  { id: "p6", who: "m2", at: "2027-01-15T09:00:00Z", satang: 1_000_000 },
  { id: "p5", who: "m1", at: "2027-01-15T07:00:00Z", satang: 600_000 },
  { id: "p4", who: "m5", at: "2027-01-14T08:00:00Z", satang: 1_000_000, cash: true },
  { id: "p3", who: "m4", at: "2027-01-14T07:00:00Z", satang: 1_000_000 },
  { id: "p2", who: "m1", at: "2027-01-14T06:00:00Z", satang: 400_000 },
  { id: "p1", who: "m3", at: "2027-01-13T06:00:00Z", satang: 1_000_000 },
];

/** SUC-117: the eye on paid rows, on sample data at the page's real width, in the session's language. Dev only. */
export default async function PaidSlipsPreview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!enabled) notFound();
  const { as, screen } = await searchParams;
  const names = NAMES[await getLocale()];
  const t = getRequestStrings();
  const viewer = VIEWERS[as as keyof typeof VIEWERS] ?? HOLDER;
  const opens = (who: Id) => mayOpenSlip({ viewerMemberId: viewer, senderMemberId: who, holderMemberId: HOLDER });
  const collection = { collectionId: "c1", collectionNumber: 1, name: format(t.collections.defaultName, { number: 1 }) };
  const href = "/dev/preview/paid-slips";

  const entries: PoolLogRowEntry[] = PAID.map((p) => ({
    kind: "collectionPayment",
    entryId: p.id,
    at: p.at,
    satang: p.satang,
    member: { memberId: p.who, displayName: names[p.who], isViewer: p.who === viewer },
    // Nobody typed a name, so the row doesn't repeat it (hasOwnCollectionName).
    collection: { ...collection, name: format(thCollections.defaultName, { number: 1 }) },
    ...(p.cash ? { via: "manual" as const, method: "cash" as const } : { via: "slip" as const, ...(opens(p.who) && { slipSrc: demoSlip.src }) }),
    confirmedByName: names[HOLDER],
    href,
  }));
  entries.splice(2, 0, {
    kind: "poolExpense",
    entryId: "x1",
    expenseId: "x1",
    at: "2027-01-15T05:00:00Z",
    satang: 240_000,
    title: names.expense,
    category: { categoryId: "food", name: names.food },
    shareCount: 5,
    isAdvance: false,
    href,
  });

  const members = (["m1", "m2", "m3", "m4", "m5"] as const).map((id): CollectionMemberRow => {
    const theirs = PAID.filter((p) => p.who === id);
    const slips = theirs.filter((p) => !p.cash && opens(id)).map(() => demoSlip.src);
    return {
      memberId: id,
      displayName: names[id],
      status: "paid",
      owedSatang: 1_000_000,
      paidSatang: 1_000_000,
      remainingSatang: 0,
      ...(theirs[0]!.cash ? { paidVia: "manual", method: "cash", recordedByName: names[HOLDER] } : { paidVia: "slip" }),
      confirmedAt: theirs[0]!.at,
      isViewer: id === viewer,
      isMoneyHolder: id === HOLDER,
      ...(slips.length > 0 && { slipSrcs: slips }),
    };
  });

  return (
    <main className="flex flex-1 flex-col pb-8" style={tripStyle("tomato")}>
      <TopBar title={screen === "round" ? collection.name : t.tripHome.tabs.pool} backHref="/dev/preview" />
      {screen === "round" ? (
        <CollectionDetail
          theme="tomato"
          summary={{ ...collection, dueDate: "2027-01-31", isOverdue: false, collectedSatang: 5_000_000, totalSatang: 5_000_000, paidCount: 5, memberCount: 5 }}
          members={members}
          canRecord={false}
        />
      ) : (
        <PoolLogList entries={entries} />
      )}
    </main>
  );
}
