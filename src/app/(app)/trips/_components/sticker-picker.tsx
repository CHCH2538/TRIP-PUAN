"use client";

import { useId } from "react";
import { Sticker } from "@/components/tp/sticker";
import { STICKER_CATEGORIES, STICKERS, type StickerCategoryId, type StickerId } from "@/domain/stickers";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { arrowTo } from "./arrow-keys";
import { useText } from "@/strings/text";
import { createTrip as thCreateTrip } from "@/strings/th/create-trip";
import { stickers as thStickers } from "@/strings/th/stickers";

export function categoryOf(sticker: StickerId): StickerCategoryId {
  return STICKERS.find((s) => s.id === sticker)?.category ?? STICKER_CATEGORIES[0].id;
}

type Props = {
  sticker: StickerId;
  onChange: (sticker: StickerId) => void;
  /** The open tab. Lifted, so สุ่มให้ can open the tab of the sticker it dealt. */
  category: StickerCategoryId;
  onCategoryChange: (category: StickerCategoryId) => void;
};

/** 84 stickers in six tabs; one is the Trip's. */
export function StickerPicker({ sticker, onChange, category, onCategoryChange }: Props) {
  const t = { createTrip: useText("createTrip", thCreateTrip), stickers: useText("stickers", thStickers) };
  const ids = useId();
  const labelId = `${ids}-label`;
  const tab = STICKER_CATEGORIES.find((c) => c.id === category) ?? STICKER_CATEGORIES[0];
  const stickers: ReadonlyArray<StickerId> = tab.stickers;
  const chosenIndex = stickers.indexOf(sticker);

  return (
    <div>
      <span id={labelId} className="mt-5 mb-2 block text-label">
        {format(t.createTrip.look.stickers, { count: STICKERS.length })}
      </span>
      <div role="tablist" aria-label={t.createTrip.look.stickerTabs} className="-mx-4 mb-2.5 flex gap-2 overflow-x-auto px-4 pt-0.5 pb-1 [scrollbar-width:none]">
        {STICKER_CATEGORIES.map((c, i) => {
          const selected = c.id === tab.id;
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              id={`${ids}-tab-${c.id}`}
              aria-selected={selected}
              aria-controls={`${ids}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onCategoryChange(c.id)}
              onKeyDown={(e) => {
                const next = arrowTo(e);
                if (next !== null) onCategoryChange(STICKER_CATEGORIES[next]!.id);
              }}
              className={cn(
                "inline-flex min-h-11 flex-none cursor-pointer items-center gap-1.5 rounded-full border-2 border-ink bg-surface-raised py-0 pr-3 pl-1.5 text-[13px] font-semibold text-ink",
                selected && "bg-ink text-surface",
              )}
            >
              <Sticker id={STICKER_CATEGORIES[i]!.stickers[0]} size={26} />
              {t.stickers.categories[c.id]}
            </button>
          );
        })}
      </div>
      <div id={`${ids}-panel`} role="tabpanel" aria-labelledby={`${ids}-tab-${tab.id}`}>
        <div role="radiogroup" aria-labelledby={labelId} className="grid grid-cols-6 gap-2">
          {stickers.map((id, i) => {
            const chosen = i === chosenIndex;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={chosen}
                aria-label={t.stickers.names[id]}
                tabIndex={chosen || (chosenIndex < 0 && i === 0) ? 0 : -1}
                onClick={() => onChange(id)}
                onKeyDown={(e) => {
                  const next = arrowTo(e);
                  if (next !== null) onChange(stickers[next]!);
                }}
                className={cn(
                  "grid aspect-square min-h-11 min-w-0 cursor-pointer place-items-center rounded-full border-2 border-line bg-surface-raised p-0",
                  chosen && "border-ink bg-sun",
                )}
              >
                <Sticker id={id} size={40} className="h-auto w-[74%]" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
