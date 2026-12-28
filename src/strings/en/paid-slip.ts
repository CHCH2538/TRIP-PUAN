// The eye button on a paid row that opens its Slip, and the full-screen Slip behind it (SUC-117).
import type { Strings } from "@/strings";

export const paidSlip = {
  /** The eye's spoken name. */
  view: "View {name}'s Slip",
  /** The picture's alt. */
  alt: "{name}'s Slip",
  viewer: {
    title: "Slip photo",
    close: "Close Slip photo",
    failed: "Couldn't load the photo",
    failedBody: "Maybe the connection. The Slip photo is still saved.",
  },
  /** Paid in parts: one Slip per part, the newest first. */
  count: "Slip {n} of {total}",
  newer: "Newer Slip",
  older: "Older Slip",
} as const satisfies Strings["paidSlip"];
