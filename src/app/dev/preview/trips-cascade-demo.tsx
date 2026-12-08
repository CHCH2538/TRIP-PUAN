"use client";

// SUC-15 My Trips cascade for the design system preview (dev only): the Trip cards deal in the way
// they do when the Trip switcher opens My Trips. Replay remounts the grid with a new key.
import { useState } from "react";
import { Lock, RotateCcw } from "lucide-react";
import { AddTripTile, TripTile, TripTiles, type TripTileProps } from "@/components/tp/trip-tile";
import { Button } from "@/components/tp/button";
import { dealt } from "@/app/(app)/(my-trips)/_components/deal";

type Tile = Omit<TripTileProps, "href">;

const NOW: Tile = {
  wide: true,
  theme: "tomato",
  code: "HND",
  sticker: "tokyo_tower",
  name: "โตเกียว 5 วัน",
  meta: "3–7 เม.ย. · 6 คน",
  status: { text: "ต้องจ่าย ฿10,000", variant: "unpaid" },
};
const UPCOMING: Tile[] = [
  { theme: "navy", code: "TDX", sticker: "desert_island", name: "เกาะกูด 4 วัน 3 คืน", meta: "14–17 ก.พ. · 8 คน", status: { text: "จ่ายครบแล้ว", variant: "paid" } },
  { theme: "sun", code: "NNT", sticker: "snow-capped_mountain", name: "น่าน", meta: "ธ.ค. · 4 คน" },
  { theme: "mint", code: "KBV", sticker: "luggage", name: "กระบี่ทริปบริษัท", meta: "ม.ค. · 12 คน", status: { text: "รอตรวจสลิป", variant: "wait" } },
];
const CLOSED: Tile[] = [
  { theme: "cobalt", code: "CNX", sticker: "luggage", name: "เชียงใหม่ 3 วัน", meta: "ต.ค. · 5 คน", closed: true, status: { text: "ปิดทริปแล้ว", variant: "line", icon: Lock } },
  { theme: "navy", code: "ICN", sticker: "moai", name: "โซล", meta: "ส.ค. · 6 คน", closed: true, status: { text: "ปิดทริปแล้ว", variant: "line", icon: Lock } },
];

export function TripsCascadeDemo() {
  const [round, setRound] = useState(0);
  // Same order as My Trips: the Trip in progress, Pre-trip with Create trip, then Closed.
  let i = 0;
  const tile = (t: Tile, key: string) => <TripTile key={key} href="#cascade" {...t} {...dealt(i++)} />;
  return (
    <div className="mt-3">
      <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => setRound((n) => n + 1)}>
        เล่นอีกครั้ง
      </Button>
      <div key={round} className="mt-2 grid gap-4">
        <TripTiles>{tile(NOW, "now")}</TripTiles>
        <TripTiles>
          {UPCOMING.map((t) => tile(t, t.code))}
          <AddTripTile href="#cascade" {...dealt(i++)} />
        </TripTiles>
        <TripTiles>{CLOSED.map((t) => tile(t, t.code))}</TripTiles>
      </div>
    </div>
  );
}
