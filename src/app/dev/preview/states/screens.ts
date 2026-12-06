// The state screens shown full size at /dev/preview/states/<slug> and framed in the preview (dev only).
export const STATE_SCREENS = [
  { slug: "not-found", label: "S19 bad link: app/not-found.tsx (also any unknown URL)" },
  { slug: "trip-not-found", label: "S19 inside a Trip: trips/[tripId]/not-found.tsx" },
  { slug: "error", label: "S20 online: (app)/error.tsx; retry refetches (offline: the OfflineState above)" },
  { slug: "throw", label: "S20 for real: this page throws and its error.tsx catches it" },
  { slug: "trip-home", label: "loading · S06 Trip home" },
  { slug: "pool-log", label: "loading · S12 Pool log" },
  { slug: "change-history", label: "loading · S12 Change history" },
  { slug: "collection", label: "loading · S08 Collection" },
  { slug: "pay", label: "loading · S09 Pay" },
  { slug: "slip", label: "loading · S10 Send a Slip" },
  { slug: "new-collection", label: "loading · S07 New Collection" },
  { slug: "members", label: "loading · S16 Members" },
  { slug: "invite", label: "loading · S04 Invite" },
  { slug: "settings", label: "loading · Trip settings" },
  { slug: "line-group", label: "loading · LINE group" },
  { slug: "join", label: "loading · S05 Join" },
  { slug: "new-trip", label: "loading · S03 Create trip" },
  { slug: "my-trips", label: "loading · S02 My trips" },
] as const;

export type StateScreenSlug = (typeof STATE_SCREENS)[number]["slug"];
