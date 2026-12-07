// State screens shared by every route (ui-v1 S19 and S20): not found, error or offline, loading.
// Retry and its busy label come from tp.offline, so the S20 button reads the same everywhere.
import type { Strings } from "@/strings";

export const errors = {
  // Screen readers hear this while a screen's skeleton shows.
  loading: "Loading…",
  toMyTrips: "Go to My Trips",
  // S19 bad link: a mistyped or broken URL anywhere in the app.
  notFound: {
    title: "Page not found",
    body: "The link may be mistyped or cut short.",
  },
  // S19 inside a Trip: the Trip or its page is gone, or the person isn't a Member. Never names the Trip.
  tripNotFound: {
    title: "Can't open this page",
    body: "The link may be wrong or deleted. If you're not a Member of this Trip yet, ask a Member for the Invite link.",
  },
  // S20 while online: the server failed. Offline uses tp.offline (Can't connect).
  failed: {
    title: "Something went wrong",
    body: "This page didn't load. Try again.",
  },
  // After the reload, a form that kept what was typed (SUC-78) puts it back and says so, in one line.
  draftRestored: "The app was just updated. What you typed is back. Check it, then tap the button below again.",
  // S20 after a new version went live while this page was open: the tap reached nothing (SUC-78).
  updated: {
    title: "The app was just updated",
    body: "What you just tapped wasn't saved. Reload this page, then do it again. You'll need to type it again.",
    bodyKept: "What you just tapped wasn't saved. Reload this page and what you typed will come back. Then tap again.",
    action: "Reload this page",
    reloading: "Reloading…",
  },
} as const satisfies Strings["errors"];
