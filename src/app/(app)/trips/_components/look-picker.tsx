"use client";

import { useState } from "react";
import { Field } from "@/components/tp/field";
import { TripTile, TripTiles } from "@/components/tp/trip-tile";
import { suggestTripCode, tripCodeAirport } from "@/domain/trip-code";
import { format } from "@/strings/format";
import type { Strings } from "@/strings";
import { ColourPicker } from "./colour-picker";
import { shuffleLook, suggestedCode, themeKey, typeCode, type LookDraft } from "./look-draft";
import { categoryOf, StickerPicker } from "./sticker-picker";
import type { Locale } from "@/strings/locale";
import { useLocale, useText } from "@/strings/text";
import { createTrip as thCreateTrip } from "@/strings/th/create-trip";

export type LookPickerProps = {
  value: LookDraft;
  onChange: (look: LookDraft) => void;
  /** The code follows this destination until the creator types their own. */
  destination: string;
  /**
   * The airport picked in Create trip's destination search (SUC-68): the code follows it instead of
   * the text. `airport` is the name the picked row showed ("สนามบินอิตามิ").
   */
  picked?: { code: string; airport: string };
  /** What the live preview tile says under the cover. */
  preview: { name: string; meta: string };
  codeError?: string;
};

/** "ตามปลายทาง (สนามบินฮาเนดะ, โตเกียว) …": the hint naming the airport, when the code is an airport's. */
function airportHelp(destination: string, t: Strings["createTrip"]["look"], locale: Locale): string | null {
  const named = tripCodeAirport(destination, locale);
  if (!named) return null;
  const place = named.airport === named.city ? format(t.airport, named) : format(t.airportInCity, named);
  return format(t.codeFollowsAirport, { place });
}

/**
 * The Trip's poster (S03 look step, S17): a live preview tile, the 3-letter code, a colour and a
 * sticker. The same picker on Create trip and Trip settings.
 */
export function LookPicker({ value, onChange, destination, picked, preview, codeError }: LookPickerProps) {
  const t = useText("createTrip", thCreateTrip).look;
  const locale = useLocale();
  const [category, setCategory] = useState(() => categoryOf(value.sticker));
  const suggestion = picked?.code ?? suggestTripCode(destination);
  const type = (raw: string) => {
    const typed = typeCode(raw, destination);
    return picked ? { ...typed, typed: typed.code !== picked.code } : typed;
  };

  const shuffle = () => {
    const dealt = shuffleLook();
    setCategory(categoryOf(dealt.sticker));
    onChange({ ...value, ...dealt });
  };

  const codeHelp = value.typed ? (
    <>
      {t.codeTyped}
      {suggestion ? (
        <>
          {" · "}
          <button
            type="button"
            onClick={() => onChange({ ...value, ...(picked ? { code: picked.code, typed: false } : suggestedCode(destination)) })}
            className="inline-flex min-h-11 cursor-pointer items-center border-0 bg-transparent p-0 font-bold text-ink underline decoration-2 underline-offset-3"
          >
            {format(t.useSuggestion, { code: suggestion })}
          </button>
        </>
      ) : null}
    </>
  ) : picked ? (
    format(t.codeFollowsAirport, { place: picked.airport })
  ) : suggestion ? (
    airportHelp(destination, t, locale) ?? t.codeFollows
  ) : (
    t.codeNoSuggestion
  );

  return (
    <div>
      {/* The tile as it will show in ทริปของฉัน. Decorative: everything it shows is picked below. */}
      <p className="m-0 mt-3.5 text-label">{t.previewCaption}</p>
      <TripTiles inert aria-hidden="true" className="pointer-events-none mt-1.5">
        <TripTile
          wide
          href="#"
          theme={themeKey(value.theme)}
          code={value.code || "···"}
          sticker={value.sticker}
          name={preview.name}
          meta={preview.meta}
        />
      </TripTiles>

      <Field
        variant="code"
        label={t.code}
        value={value.code}
        onChange={(e) => onChange({ ...value, ...type(e.target.value) })}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        help={codeHelp}
        error={codeError}
        className="mt-[18px]"
      />

      <ColourPicker theme={value.theme} onChange={(theme) => onChange({ ...value, theme })} onShuffle={shuffle} />

      <StickerPicker
        sticker={value.sticker}
        onChange={(sticker) => onChange({ ...value, sticker })}
        category={category}
        onCategoryChange={setCategory}
      />
    </div>
  );
}
