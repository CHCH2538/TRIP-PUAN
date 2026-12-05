// One Trip's pages.
import type { Strings } from "@/strings";

export const trip = {
  phase: { "pre-trip": "Pre-trip", trip: "During the Trip", settling: "Settling", closed: "Closed" },
  back: "My Trips",
  members: "Members",
  // S17 Trip settings (Trip creator only). This ticket edits the look; the Money holder is SUC-9.
  settings: {
    title: "Trip settings",
    look: "Trip look",
    save: "Save",
    saving: "Saving…",
    failed: "Couldn't save",
    failedBody: "Try again. Your picks are still here.",
  },
  // SUC-79: the Trip creator edits the Trip's name, destination and dates. The field labels and the
  // messages under the fields are Create trip's (createTrip.details, createTrip.errors).
  details: {
    /** The first section of Trip settings. Its one row: the Trip's name over "{destination} · {dates}". */
    section: "Trip details",
    rowSub: "{destination} · {dates}",
    creatorOnly: "Only the trip creator can edit this",
    title: "Edit trip details",
    nameHelp: "This name shows in the LINE group. Don't use a person's name.",
    datesHelp: "Change the dates and the Itinerary and daily summary follow them.",
    lookHint: "Change the 3-letter code and colours under “Trip look” in settings.",
    saved: "Trip details saved",
    /** Under the dates in place of the help line, when they can't change. On a Closed or archived Trip nothing can, so those two lines say so. */
    datesLocked: {
      settlement: "Settling has started, so the dates can't change",
      closed: "This trip is closed, so its details can't change",
      archived: "This trip is archived, so its details can't change",
    },
    /**
     * The same three arrived while the form was open, and the save was refused (ChangedNotice, above the
     * fields, no button: the form reloads by itself). The body is `body`; once the Settlement has started
     * `stillEditable` follows it, as the name and destination still save.
     */
    changedWhileEditing: {
      title: {
        settlement: "Settling started while you were editing",
        closed: "The trip was closed while you were editing",
        archived: "The trip was archived while you were editing",
      },
      body: "Your changes were not saved.",
      stillEditable: "You can still change the name and destination. Tap Save again.",
    },
    /**
     * The new dates leave Itinerary items out. {items}: at most three by name, "Doi Suthep (3 Jan) and
     * Warorot Market (4 Jan)", or "One (3 Jan), Two (4 Jan), Three (5 Jan) and 2 more".
     */
    itineraryOutside: {
      title: "The new dates leave out {count} Itinerary {count|item|items}",
      body: "{items}. Move or delete {count|it|these} in the Itinerary first, then change the dates.",
      item: "{title} ({date})",
      separator: ", ",
      and: " and ",
      more: " and {count} more",
    },
    /** Someone who is not the Trip creator sent a save. */
    notCreator: "Only the trip creator can edit trip details",
  },
} as const satisfies Strings["trip"];
