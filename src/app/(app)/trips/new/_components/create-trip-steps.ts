import { parseBaht } from "@/domain/money";
import { parsePromptPayId } from "@/domain/promptpay-id";
import { isTripCode } from "@/domain/trip-code";
import { tripDateIssue, tripRangeIssue, tripTextIssue } from "@/domain/trip-input-limits";
import { bangkokToday } from "@/domain/trip-phase";
import type { ActionIssue } from "@/lib/action-result";
import type { LookDraft } from "../../_components/look-draft";
import type { PromptPayEntry } from "../../_components/promptpay-entry";

/** The three Create trip steps (S03), in order. */
export const STEPS = ["details", "look", "money"] as const;
export type Step = (typeof STEPS)[number];

/** A Collection planned on the money step: baht per person as typed, and a due date. */
export type CollectionDraft = { key: number; amount: string; dueDate: string };

/** SUC-86, "who holds the Pool money": the creator, or someone else / not sure yet (no Trip account yet). */
export type HolderChoice = "me" | "later";
/** SUC-86, which account is the Trip account: a copy of the creator's Personal account, or one for this Trip. */
export type AccountChoice = "personal" | "separate";

export type CreateTripDraft = {
  details: { name: string; destination: string; startDate: string; endDate: string };
  look: LookDraft;
  holder: HolderChoice;
  /** Used only while `holder` is "me". "personal" sends the choice alone: the server reads the account. */
  account: AccountChoice;
  /**
   * A separate account: typed, or read from the Money holder's own bank QR and confirmed (SUC-48). Sent
   * once, on submit, as `promptPayId` or `promptPayQr`; never shown back unmasked after it is entered.
   */
  promptPay: PromptPayEntry;
  /** Saved as Collections "เก็บเงินรอบที่ 1, 2…". May be empty. Not sent with "later". */
  collections: CollectionDraft[];
};

type MoneySent =
  | { tripAccount: "later"; collections: [] }
  | { tripAccount: "personal"; collections: { amount: string; dueDate: string }[] }
  | ({ tripAccount: "separate"; collections: { amount: string; dueDate: string }[] } & ({ promptPayQr: string } | { promptPayId: string }));

/**
 * What the money step sends (createTripInput, trip-account.ts). "later" sends no account and no
 * Collection, whatever was typed before the choice. "personal" sends the choice and never a number.
 * A separate account sends one of the typed ID or the QR's text, never both: the server reads the QR itself.
 */
export function moneySent(draft: Pick<CreateTripDraft, "holder" | "account" | "promptPay" | "collections">): MoneySent {
  if (draft.holder === "later") return { tripAccount: "later", collections: [] };
  const collections = draft.collections.map(({ amount, dueDate }) => ({ amount, dueDate }));
  if (draft.account === "personal") return { tripAccount: "personal", collections };
  return {
    tripAccount: "separate",
    ...(draft.promptPay.kind === "qr" ? { promptPayQr: draft.promptPay.payload } : { promptPayId: draft.promptPay.text }),
    collections,
  };
}

/** A collection's field, by its position: the server reports `collections.<index>.amount`. */
export type CollectionFieldName = `collections.${number}.amount` | `collections.${number}.dueDate`;
/** `dates`: the Trip's start and end, picked together in one field (SUC-88). */
export type FieldName = "name" | "destination" | "dates" | "code" | "promptPayId" | CollectionFieldName;
/**
 * `qr`: the server would not read the QR the browser accepted (rare); the field asks to type instead.
 * `unavailable`: the server can't save a PromptPay right now (SUC-53); try again later.
 * `tooFar`, `tooLong`, `badCharacter`: the Trip input limits (SUC-93, src/domain/trip-input-limits.ts).
 */
export type FieldError = "required" | "invalid" | "beforeStart" | "too_small" | "past" | "qr" | "unavailable" | "tooFar" | "tooLong" | "badCharacter";
export type FieldErrors = Partial<Record<FieldName, FieldError>>;

const FIELD_STEP: Record<Exclude<FieldName, CollectionFieldName>, Step> = {
  name: "details",
  destination: "details",
  dates: "details",
  code: "look",
  promptPayId: "money",
};

export const isCollectionField = (field: FieldName): field is CollectionFieldName => field.startsWith("collections.");
const stepOf = (field: FieldName): Step => (isCollectionField(field) ? "money" : FIELD_STEP[field]);

/**
 * What stops "ต่อไป" on a step. The server checks everything again (createTripInput); these checks
 * only save a round trip and point at the field. A past due date is left to the server, which knows
 * today's date in Bangkok. The Trip input limits (SUC-93) are the same functions the server runs;
 * `today` is the Bangkok calendar day, as the date picker uses.
 */
export function checkStep(step: Step, draft: CreateTripDraft, today: string = bangkokToday()): FieldErrors {
  const errors: FieldErrors = {};
  if (step === "details") {
    const { name, destination, startDate, endDate } = draft.details;
    if (!name.trim()) errors.name = "required";
    else if (tripTextIssue(name)) errors.name = "badCharacter";
    if (!destination.trim()) errors.destination = "required";
    else if (tripTextIssue(destination)) errors.destination = "badCharacter";
    if (!startDate || !endDate) errors.dates = "required";
    else if (endDate < startDate) errors.dates = "beforeStart";
    else if (tripDateIssue(startDate, today) || tripDateIssue(endDate, today)) errors.dates = "tooFar";
    else if (tripRangeIssue(startDate, endDate)) errors.dates = "tooLong";
  }
  if (step === "look" && !isTripCode(draft.look.code)) errors.code = "invalid";
  // SUC-86: "someone else / not sure yet" has no account and no Collection to check.
  if (step === "money" && draft.holder === "me") {
    // A QR was read and confirmed on this device; the server reads it again.
    if (draft.account === "separate" && draft.promptPay.kind === "typed") {
      if (!draft.promptPay.text.trim()) errors.promptPayId = "required";
      else if (!parsePromptPayId(draft.promptPay.text)) errors.promptPayId = "invalid";
    }
    draft.collections.forEach((collection, index) => {
      const satang = collection.amount.trim() ? parseBaht(collection.amount) : undefined;
      if (satang === undefined) errors[`collections.${index}.amount`] = "required";
      else if (satang === null) errors[`collections.${index}.amount`] = "invalid";
      else if (satang === 0) errors[`collections.${index}.amount`] = "too_small";
      if (!collection.dueDate) errors[`collections.${index}.dueDate`] = "required";
    });
  }
  return errors;
}

const COLLECTION_PATH = /^collections\.\d+\.(amount|dueDate)$/;
const COLLECTION_CODES: readonly string[] = ["required", "invalid", "too_small", "past"];

function fieldError(path: string, code: string): [FieldName, FieldError] | null {
  switch (path) {
    // The Trip input limits (SUC-93) name their own codes; anything else is the older check on that path.
    case "details.name":
    case "details.destination":
      return [path.slice("details.".length) as FieldName, code === "bad_character" ? "badCharacter" : "required"];
    case "details.startDate":
      return ["dates", code === "too_far" ? "tooFar" : "required"];
    case "details.endDate":
      return ["dates", code === "too_far" ? "tooFar" : code === "too_long" ? "tooLong" : "beforeStart"];
    case "look.code":
      return ["code", "invalid"];
    case "tripAccount":
      // SUC-86: "use my Personal account" was sent and the server found none in use (it was removed
      // since the page loaded). The form drops the option and asks for a separate account's number.
      return code === "no_personal" ? ["promptPayId", "required"] : null;
    case "promptPayId":
      // receivingAccountOf: required, invalid, both, or qr-not-payment / qr-not-promptpay / qr-damaged.
      // sealedReceivingAccount: unavailable (SUC-53).
      if (code === "unavailable") return ["promptPayId", "unavailable"];
      return ["promptPayId", code === "required" ? "required" : code.startsWith("qr-") ? "qr" : "invalid"];
    default:
      if (!COLLECTION_PATH.test(path)) return null;
      return [path as CollectionFieldName, COLLECTION_CODES.includes(code) ? (code as FieldError) : "invalid"];
  }
}

/** Why the server refused a new Trip as a whole: the open-Trip cap, or the hourly limit (SUC-40). */
export type TripRefusal = "tooManyTrips" | "rateLimited";

const TRIP_REFUSALS: Readonly<Record<string, TripRefusal>> = { too_many_trips: "tooManyTrips", rate_limited: "rateLimited" };

/**
 * Turns the server's issues (paths and codes only) into field errors, and picks the earliest step
 * that has one. On the path `trip`, the code is a TripRefusal. Anything else leaves `errors` empty,
 * and the form shows its generic error.
 */
export function errorsFromIssues(issues: ReadonlyArray<ActionIssue>): {
  step: Step;
  errors: FieldErrors;
  tripRefusal: TripRefusal | null;
  /** SUC-86: set when the creator has no Personal account to copy any more. */
  noPersonal?: true;
} {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const found = fieldError(issue.path, issue.code);
    if (found && !errors[found[0]]) errors[found[0]] = found[1];
  }
  const steps = (Object.keys(errors) as FieldName[]).map((field) => STEPS.indexOf(stepOf(field)));
  const tripRefusal = issues.flatMap((i) => (i.path === "trip" && TRIP_REFUSALS[i.code] ? [TRIP_REFUSALS[i.code]!] : []))[0] ?? null;
  const noPersonal = issues.some((i) => i.path === "tripAccount" && i.code === "no_personal") || undefined;
  return { step: STEPS[steps.length > 0 ? Math.min(...steps) : STEPS.length - 1]!, errors, tripRefusal, ...(noPersonal && { noPersonal }) };
}
