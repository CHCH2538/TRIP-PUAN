// SUC-116: the Countdown card (owner's pick, 25 Dec 2026). The bot pushes it into the Trip's linked LINE group
// at 20:00 Bangkok on a day someone sent a first Slip for a Collection. The kicker is bot.kicker.
// Group rule (SUC-77): no Member name and no ฿ figure. It says "sent", never "paid": a Slip may still be
// waiting, or have been rejected, and the group is never told which. "Today" is the 24 hours to 20:00.
import type { Strings } from "@/strings";

export const botCountdown = {
  title: "{n} more sent a Slip today",
  left: "{left} to go",
  count: "{collection} · {sent} of {total} have sent theirs",
  body: "No names. But someone here is opening their bank app now.",
  open: "Check in the app",
  alt: "{n} more sent a Slip today, {left} to go · {collection}",
} as const satisfies Strings["botCountdown"];
