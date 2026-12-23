import { TRIP_MAX_DAYS } from "@/domain/trip-input-limits";
import { format } from "@/strings/format";
import type { Strings } from "@/strings";
import { isCollectionField, type FieldError, type FieldErrors, type FieldName } from "./create-trip-steps";
import { receivingAccount as thReceivingAccount } from "@/strings/th/receiving-account";

/** The message under a field: says the fix (design system Field). */
export function fieldErrorText(t: Strings["createTrip"]["errors"], errors: FieldErrors, field: FieldName): string | undefined {
  const error: FieldError | undefined = errors[field];
  if (!error) return undefined;
  if (isCollectionField(field)) {
    const kind = field.slice(field.lastIndexOf(".") + 1);
    const messages: Readonly<Record<string, string>> =
      kind === "amount"
        ? t.collectionAmount
        : kind === "untilDate"
          ? t.collectionUntil
          : kind === "target"
            ? t.collectionTarget
            : kind === "stop"
              ? t.collectionStop
              : t.collectionDue;
    return messages[error] ?? messages.invalid;
  }
  switch (field) {
    case "dates":
      if (error === "tooLong") return format(t.datesTooLong, { days: TRIP_MAX_DAYS });
      if (error === "tooFar") return t.datesTooFar;
      return error === "beforeStart" ? t.beforeStart : t.dates;
    case "budget":
      return t.collectionAmount.invalid;
    case "code":
      return t.code;
    case "promptPayId":
      // SUC-53: one message for every screen that saves a PromptPay, kept with the receiving account.
      if (error === "unavailable") return thReceivingAccount.unavailable;
      return error === "required" ? t.promptPayRequired : error === "qr" ? t.promptPayQr : t.promptPayInvalid;
    default:
      // name or destination
      return error === "badCharacter" ? t.badCharacter : t[field];
  }
}
