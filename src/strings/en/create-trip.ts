// Create trip (S03) and the look picker it shares with Trip settings (S17).
import type { Strings } from "@/strings";

export const createTrip = {
  title: "Create a Trip",
  steps: { details: "Details", look: "Trip look", money: "Money" },
  next: "Next",
  submit: "Create a Trip",
  submitting: "Creating Trip…",
  fix: "Fix {count} {count|field|fields} to create the Trip",
  fixBody: "See the message under each field.",
  failed: "Couldn't create the Trip",
  failedBody: "Try again. Everything you typed is still here.",
  tooManyTrips: "You already have {max} open Trips",
  tooManyTripsBody: "You can create a new one once a Trip is Closed.",
  /** SUC-40: at most 5 new Trips an hour per person. */
  rateLimited: "That's a lot of new Trips",
  rateLimitedBody: "Wait up to an hour, then try again. Everything you typed is still here.",
  details: {
    name: "Trip name",
    namePlaceholder: "e.g. Tokyo, 5 days",
    /** SUC-77: the Trip name is the kicker of every LINE group card. */
    nameHelp: "This name shows in the LINE group. Don't put a person's name in it.",
    destination: "Where to",
    destinationPlaceholder: "e.g. Tokyo, Japan",
    /** SUC-68 place search: said politely to screen readers as the rows change. */
    placesFound: "{count} {count|place|places} found",
    /** SUC-68: nothing on the airport list matches. Information, not an error. */
    placeNotFound: "“{typed}” isn't in the airport list.",
    placeNotFoundBody: "You can keep this name; set the 3-letter code on the next step.",
    /** SUC-68: under the field once a row is picked. {airport}: look.airport, or the airport's English name. */
    codePicked: "Trip code {code} ({airport}) · change it on the next step",
    dates: "Trip dates",
  },
  look: {
    previewName: "Trip name",
    previewMembers: "1 person",
    code: "3-letter code",
    /** The word over the preview tile: it shows the look, it is not a Trip to open (SUC-74). */
    previewCaption: "Preview",
    codeFollows: "Follows the destination: change the destination and the code changes too. Or type your own.",
    /** codeFollows, naming the airport the code comes from (A-25). {place}: airport or airportInCity. */
    codeFollowsAirport: "Follows the destination ({place}): change the destination and the code changes too. Or type your own.",
    airport: "{airport} Airport",
    airportInCity: "{airport} Airport, {city}",
    codeNoSuggestion: "Type 3 letters A–Z, like the airport code for where you're going.",
    codeTyped: "Set by you. Changing the destination won't change it.",
    useSuggestion: "Use {code} from the destination",
    colour: "Trip colour",
    shuffle: "Shuffle",
    mix: "Mix your own · 3 tones, any hue",
    mixSwatch: "Your own mix, {tone}",
    hue: "Hue",
    /** What the hue slider says instead of its number: "Sky blue · Bright". */
    hueValue: "{hue} · {tone}",
    tone: "Tone",
    stickers: "Stickers · {count}",
    stickerTabs: "Sticker categories",
    later: "You can change all of this later in Trip settings.",
  },
  money: {
    /** SUC-86: who holds the Pool money, then which account is the Trip account. */
    holder: {
      question: "Who holds the Pool wallet money?",
      me: "I do",
      meSub: "The Pool wallet money comes into the account I choose",
      later: "Someone else, or not sure yet",
      laterSub: "Invite friends first, then choose",
    },
    account: {
      label: "Trip account",
      /** Shown only when the creator has a Personal account saved. */
      personal: "Use my Personal account",
      /** The Personal option's second line for a PromptPay. A bank account is `myPromptPay.method.bankSaved`. */
      personalPromptPay: "PromptPay ···· {last4}",
      separate: "A separate account for this Trip",
      separateSub: "Type it, or read it from a bank QR",
      help: "Once chosen, it is this Trip's account. If you change your Personal account later, this Trip doesn't change.",
    },
    promptPay: "The Trip account's PromptPay",
    promptPayPlaceholder: "Mobile number linked to PromptPay",
    promptPayHelp: "A 10-digit mobile number or a 13-digit national ID number",
    promptPayNationalId: "A national ID number works, but if you have a mobile number linked to PromptPay, use that instead.",
    collections: "Collections (optional)",
    collection: "Collection {number}",
    removeCollection: "Remove Collection {number}",
    collectionAmount: "Per person",
    collectionDue: "Due date",
    addCollection: "Add a Collection",
    total: "Total per person",
    collectionsHelp: "Everyone pays the same. Members see every Collection when they join, and the bot reminds them before each due date. You can skip this and add Collections later on the Trip page.",
    /** SUC-111: a round is one Collection, or repeats every week or month (ADR 0012), as on S07. */
    repeat: {
      label: "How often",
      once: "Once",
      weekly: "Every week",
      monthly: "Every month",
    },
    perWeek: "Per person each week",
    perMonth: "Per person each month",
    firstDue: "First due date",
    until: "Collect until (optional)",
    target: "Stop when each person has paid (optional)",
    stopHelp: "Fill in at least one. With both, it stops at whichever comes first.",
    /** The live plan under a repeating round: how many, the last due date, and the last round's amount. */
    plan: "{count} {count|Collection|Collections}, the last on {date}",
    planLastSmaller: "{count} {count|Collection|Collections}, the last on {date} for {amount}",
  },
  errors: {
    name: "Enter a Trip name",
    destination: "Enter where you're going",
    dates: "Pick the start and end dates",
    beforeStart: "Return date can't be before the start date",
    /** SUC-93, the Trip input limits (designer, Jira 12335). {days}: TRIP_MAX_DAYS. */
    datesTooLong: "A trip can be up to {days} days. Pick an earlier end date.",
    datesTooFar: "These dates are too far from today. Pick dates closer to now.",
    /** SUC-93: under the name or the destination. The character can't be seen, so it says to type again. */
    badCharacter: "This has a character that can't be used, often from pasted text. Delete it and type it again.",
    code: "Enter 3 letters, A–Z",
    promptPayRequired: "Enter the mobile number or national ID number linked to PromptPay",
    promptPayInvalid: "Use a 10-digit mobile number or 13-digit national ID number linked to PromptPay",
    /** The server refused a QR the browser had read: the picture is gone, so ask to type. */
    promptPayQr: "Can't use this QR. Type the mobile number or national ID number linked to PromptPay instead.",
    collectionAmount: {
      required: "Enter an amount per person",
      invalid: "Enter a number, like 1,500",
      too_small: "Enter an amount over ฿0",
    },
    collectionDue: {
      required: "Pick a due date",
      invalid: "Pick a date from the calendar",
      past: "Due date must be today or later",
    },
    /** SUC-111: a repeating round's stops, as S07 says them. */
    collectionUntil: {
      invalid: "Pick a date from the calendar",
      before_first: "The last date can't be before the first due date",
    },
    collectionTarget: {
      invalid: "Enter a number, like 6,000",
      too_small: "Enter an amount over ฿0",
    },
    collectionStop: {
      required: "Enter a last date, or an amount to collect in all",
      too_many: "24 rounds at most. Pick an earlier date or a bigger amount each round.",
      too_big: "Too many Collections to save at once. Use fewer rounds and add the rest on the Trip page later.",
      too_many_plans: "Up to 3 repeating rounds",
      invalid: "Check this round again",
    },
  },
} as const satisfies Strings["createTrip"];
