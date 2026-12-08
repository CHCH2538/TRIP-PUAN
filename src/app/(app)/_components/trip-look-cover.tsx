import { Cover, type CoverProps } from "@/components/tp/cover";
import { mixKey } from "@/domain/trip-theme";
import type { TripLook } from "@/server/data/trips";

/** A Trip's poster (Invite, Join) from its stored look. */
export function TripLookCover({ look, ...props }: { look: TripLook } & Omit<CoverProps, "theme" | "code" | "sticker">) {
  const theme = look.theme.kind === "preset" ? look.theme.id : mixKey(look.theme.hue, look.theme.tone);
  return <Cover theme={theme} code={look.code} sticker={look.sticker} {...props} />;
}
