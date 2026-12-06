"use client";

import { Field, type FieldProps } from "./field";

/**
 * What an amount box may hold: digits (Thai digits too, as parseBaht reads them), thousands commas
 * before the point, one point and at most two decimals. Everything else, typed or pasted, is dropped:
 * "฿1,250.505 บาท" → "1,250.50", ".5" → "0.5". The server still checks the commas are grouped by three.
 */
function amountText(raw: string): string {
  const [whole = "", ...decimals] = raw.replace(/[^0-9๐-๙.,]/g, "").split(".");
  if (decimals.length === 0) return whole;
  return `${whole || "0"}.${decimals.join("").replaceAll(",", "").slice(0, 2)}`;
}

export type AmountFieldProps = Omit<FieldProps, "prefix" | "inputMode" | "type" | "onChange"> & {
  /** The cleaned text: still typed baht, parsed once on the server. */
  onValueChange: (text: string) => void;
};

/**
 * A baht amount Field: ฿ prefix, the decimal keypad, and only an amount can be typed or pasted. A
 * hardware keyboard can't put letters in. The server still parses and checks it (bahtAmount).
 */
export function AmountField({ onValueChange, onCompositionEnd, ...field }: AmountFieldProps) {
  return (
    <Field
      prefix="฿"
      inputMode="decimal"
      autoComplete="off"
      {...field}
      onChange={(event) => {
        // An input method mid-composition (Japanese, Chinese) owns the text until it ends: cleaning it
        // now would break the composition. compositionend cleans it.
        const composing = (event.nativeEvent as InputEvent).isComposing;
        onValueChange(composing ? event.target.value : amountText(event.target.value));
      }}
      onCompositionEnd={(event) => {
        onValueChange(amountText(event.currentTarget.value));
        onCompositionEnd?.(event);
      }}
    />
  );
}
