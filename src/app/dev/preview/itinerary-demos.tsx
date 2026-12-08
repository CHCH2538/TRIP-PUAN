"use client";

// SUC-19 Itinerary, for the design system preview (dev only). The creator list is live: moves, adds,
// edits and deletes change the demo's own state. Neutral titles only, no real places.
import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { buttonVariants } from "@/components/tp/button-variants";
import type { ActionResult } from "@/lib/action-result";
import type { FormAction } from "@/app/(app)/trips/[tripId]/collections/_components/types";
import { DeleteItinerarySheet } from "@/app/(app)/trips/[tripId]/itinerary/_components/delete-itinerary-sheet";
import { ItineraryItemSheet } from "@/app/(app)/trips/[tripId]/itinerary/_components/itinerary-item-sheet";
import { ItineraryList } from "@/app/(app)/trips/[tripId]/itinerary/_components/itinerary-list";
import {
  itineraryHref,
  itineraryOpenerId,
  moveItem,
  readItineraryTarget,
  type ItineraryEntry,
} from "@/app/(app)/trips/[tripId]/itinerary/_components/itinerary-order";
import { getStrings } from "@/strings";

const BASE = "/dev/preview";
const START = "2028-01-15";
const END = "2028-01-19";
const TODAY = "2028-01-17";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** IDs for items added in the demo. */
let added = 0;

const ITEMS: ItineraryEntry[] = [
  { itemId: "a", date: "2028-01-15", time: "06:30", title: "เจอกันที่จุดนัด", note: "มาก่อนเวลาสิบห้านาที" },
  { itemId: "b", date: "2028-01-15", time: "14:00", title: "เช็กอิน", mapUrl: "https://example.com/map/hotel" },
  { itemId: "c", date: "2028-01-15", title: "ตลาดเย็น", note: "เดินไปได้\nพกเงินสดไว้นิดหน่อย", mapUrl: "https://example.com/map/market" },
  { itemId: "d", date: "2028-01-15", title: "ร้านของหวานใกล้ที่พัก" },
  { itemId: "e", date: "2028-01-16", time: "08:00", title: "อาหารเช้าที่โรงแรม" },
  { itemId: "f", date: "2028-01-16", time: "10:00", title: "ล่องเรือ", note: "จองไว้แล้ว 6 ที่" },
  { itemId: "g", date: "2028-01-17", time: "09:00", title: "ขึ้นเขาชมวิว", mapUrl: "https://example.com/map/view" },
  { itemId: "h", date: "2028-01-17", time: "12:30", title: "อาหารกลางวัน" },
  { itemId: "i", date: "2028-01-17", title: "คาเฟ่ริมน้ำ" },
  { itemId: "j", date: "2028-01-19", time: "11:00", title: "เช็กเอาต์" },
];

const LONG: ItineraryEntry[] = [
  {
    itemId: "l1",
    date: "2028-01-15",
    time: "05:45",
    title: "นัดรวมพลหน้าทางเข้าฝั่งตะวันออกก่อนขึ้นรถตู้ที่จองไว้ล่วงหน้าทั้งสองคันเพื่อเดินทางไปที่พัก",
    note: "ใครมาถึงก่อนช่วยเช็กชื่อคนในกลุ่มให้ครบ ถ้ามาสายให้ทักในกลุ่ม LINE ก่อนอย่างน้อยครึ่งชั่วโมง จะได้รอถูก",
    mapUrl: "https://example.com/map/meet",
  },
  ...Array.from({ length: 8 }, (_, i) => ({ itemId: `m${i}`, date: "2028-01-16", title: `กิจกรรมช่วงบ่ายลำดับที่ ${i + 1}` })),
  { itemId: "o1", date: "2028-01-22", time: "10:00", title: "รายการที่วันหลุดช่วงทริป" },
];

function State({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      {children}
    </div>
  );
}

/** A phone-width frame with the screen's TopBar, as the page will render it. */
function Screen({ children }: { children: ReactNode }) {
  const t = getStrings().itinerary;
  return (
    <div className="max-w-[420px] border-2 border-ink bg-surface px-4 pb-6">
      <TopBar title={t.title} backHref="#itinerary" as="h2" />
      {children}
    </div>
  );
}

type Variant = "ok" | "slow" | "failed" | "forbidden" | "invalid";

function variantAction(variant: Variant, onOk: (formData: FormData) => void): FormAction {
  return async (_previous, formData): Promise<ActionResult> => {
    await wait(variant === "slow" ? 2500 : 600);
    if (variant === "failed") return { ok: false, error: "failed" };
    if (variant === "forbidden") return { ok: false, error: "forbidden" };
    if (variant === "invalid") {
      return { ok: false, error: "invalid", issues: [{ path: "date", code: "out_of_range" }, { path: "note", code: "too_long" }] };
    }
    onOk(formData);
    return { ok: true, data: undefined };
  };
}

function Sheets({ items, setItems }: { items: ItineraryEntry[]; setItems: (update: (list: ItineraryEntry[]) => ItineraryEntry[]) => void }) {
  const params = useSearchParams();
  const target = readItineraryTarget(params);
  const variant = (params.get("itin") ?? "ok") as Variant;
  if (!target) return null;

  const save = variantAction(variant, (formData) => {
    const entry: ItineraryEntry = {
      itemId: String(formData.get("itemId") ?? `new-${++added}`),
      date: String(formData.get("date")),
      time: String(formData.get("time") ?? "") || undefined,
      title: String(formData.get("title") ?? "").trim(),
      note: String(formData.get("note") ?? "").trim() || undefined,
      mapUrl: String(formData.get("mapUrl") ?? "").trim() || undefined,
    };
    setItems((list) => (list.some((i) => i.itemId === entry.itemId) ? list.map((i) => (i.itemId === entry.itemId ? entry : i)) : [...list, entry]));
  });

  if (target.sheet === "new") {
    return (
      <ItineraryItemSheet
        key={`new-${target.date ?? ""}-${variant}`}
        tripId="t1"
        startDate={START}
        endDate={END}
        defaultDate={target.date ?? TODAY}
        action={save}
        closeHref={BASE}
        openerId={itineraryOpenerId(target)}
      />
    );
  }
  const item = items.find((i) => i.itemId === target.itemId);
  if (!item) return null;
  if (target.sheet === "edit") {
    return (
      <ItineraryItemSheet
        key={`edit-${item.itemId}-${variant}`}
        tripId="t1"
        startDate={START}
        endDate={END}
        initial={item}
        action={save}
        closeHref={BASE}
        deleteHref={itineraryHref(BASE, { sheet: "delete", itemId: item.itemId })}
        openerId={itineraryOpenerId(target)}
      />
    );
  }
  return (
    <DeleteItinerarySheet
      key={`delete-${item.itemId}-${variant}`}
      tripId="t1"
      item={item}
      action={variantAction(variant, () => setItems((list) => list.filter((i) => i.itemId !== item.itemId)))}
      closeHref={itineraryHref(BASE, { sheet: "edit", itemId: item.itemId })}
      listHref={BASE}
    />
  );
}

const demoLink = (label: string, href: string) => (
  <Link href={href} scroll={false} className={buttonVariants({ variant: "secondary", size: "sm" })}>
    {label}
  </Link>
);

export function ItineraryDemos() {
  const [items, setItems] = useState(ITEMS);
  const [moveFails, setMoveFails] = useState(false);
  const moveAction: FormAction = async (_previous, formData) => {
    await wait(500);
    if (moveFails) return { ok: false, error: "failed" };
    const direction = formData.get("direction") === "down" ? "down" : "up";
    setItems((list) => moveItem(list, String(formData.get("itemId")), direction));
    return { ok: true, data: undefined };
  };
  const q = (extra: string) => `${BASE}?${extra}`;

  return (
    <>
      <State label="Trip creator, during the Trip (today = day 3): add, edit (pencil), จัดลำดับ moves untimed items">
        <Screen>
          <ItineraryList tripId="t1" startDate={START} endDate={END} today={TODAY} items={items} canEdit basePath={BASE} moveAction={moveAction} />
        </Screen>
        <label className="mt-2 flex min-h-11 items-center gap-2 text-small" lang="en">
          <input type="checkbox" checked={moveFails} onChange={(e) => setMoveFails(e.target.checked)} className="size-5" />
          next move fails (the order springs back, an alert says so)
        </label>
      </State>

      <State label="sheet states (open over the list above)">
        <div className="flex flex-wrap gap-2" lang="en">
          {demoLink("add, day 2 preset", q("item=new&date=2028-01-16"))}
          {demoLink("edit with map link", q("item=b"))}
          {demoLink("save is slow (pending)", q("item=new&itin=slow"))}
          {demoLink("save fails", q("item=c&itin=failed"))}
          {demoLink("server says invalid", q("item=c&itin=invalid"))}
          {demoLink("not the creator any more", q("item=c&itin=forbidden"))}
          {demoLink("delete confirm", q("item=d&delete=1"))}
          {demoLink("delete fails", q("item=d&delete=1&itin=failed"))}
          {demoLink("delete, not the creator", q("item=d&delete=1&itin=forbidden"))}
        </div>
        <p className="m-0 mt-2 text-small text-ink-muted" lang="en">
          Local checks: leave ทำอะไร empty, or type ftp://x or javascript:alert(1) in the map link, then save.
        </p>
      </State>

      <State label="Member: read only, map links open outside the app">
        <Screen>
          <ItineraryList tripId="t1" startDate={START} endDate={END} today={TODAY} items={ITEMS} canEdit={false} basePath={BASE} />
        </Screen>
      </State>

      <State label="before the Trip: no today mark, no ไปที่วันนี้">
        <Screen>
          <ItineraryList tripId="t1" startDate={START} endDate={END} today="2028-01-02" items={ITEMS.slice(0, 4)} canEdit={false} basePath={BASE} />
        </Screen>
      </State>

      <State label="long Thai text, many untimed items in one day, an item outside the Trip's dates (layout only: its sheets open from the first list)">
        <Screen>
          <ItineraryList tripId="t1" startDate={START} endDate={END} today={TODAY} items={LONG} canEdit basePath={BASE} moveAction={async () => ({ ok: true, data: undefined })} />
        </Screen>
      </State>

      <State label="empty: Trip creator (leads to the first item)">
        <Screen>
          <ItineraryList tripId="t1" startDate={START} endDate={END} today={TODAY} items={[]} canEdit basePath={BASE} />
        </Screen>
      </State>
      <State label="empty: Member">
        <Screen>
          <ItineraryList tripId="t1" startDate={START} endDate={END} today={TODAY} items={[]} canEdit={false} basePath={BASE} />
        </Screen>
      </State>

      <Suspense fallback={null}>
        <Sheets items={items} setItems={setItems} />
      </Suspense>
    </>
  );
}
