// Link previews (SUC-80): the title and description LINE shows under a link to the app, picked from the
// kind of link alone. LINE's crawler is signed out, so these never name a Trip, a Member or an amount.
// Home and "any other Trip page" use app.tagline as their description.
import type { Strings } from "@/strings";

export const linkPreview = {
  invite: { title: "You're invited to a trip", description: "Open with LINE to see the trip and join" },
  collection: { title: "Trip collection", description: "Open in Trip Puan to see what you owe" },
  settlement: { title: "Trip settle-up", description: "Open in Trip Puan to see who to pay" },
  tripTitle: "Open the trip in Trip Puan",
  /** What public/cards/og-v1.png shows: the lockup and the line under it (the picture's line is Thai). */
  imageAlt: "Trip Puan. Trip money? We'll keep track.",
} as const satisfies Strings["linkPreview"];
