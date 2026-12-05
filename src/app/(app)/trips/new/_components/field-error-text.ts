import { getStrings } from "@/strings/thai";
import type { Strings } from "@/strings";
import { isCollectionField, type FieldError, type FieldErrors, type FieldName } from "./create-trip-steps";

/** The message under a field: says the fix (design system Field). */
export function fieldErrorText(t: Strings["createTrip"]["errors"], errors: FieldErrors, field: FieldName): string | undefined {
  const error: FieldError | undefined = errors[field];
  if (!error) return undefined;
  if (isCollectionField(field)) {
    const messages: Readonly<Record<string, string>> = field.endsWith(".amount") ? t.collectionAmount : t.collectionDue;
    return messages[error] ?? messages.invalid;
  }
  switch (field) {
    case "dates":
      return error === "beforeStart" ? t.beforeStart : t.dates;
    case "code":
      return t.code;
    case "promptPayId":
      // SUC-53: one message for every screen that saves a PromptPay, kept with the receiving account.
      if (error === "unavailable") return getStrings().receivingAccount.unavailable;
      return error === "required" ? t.promptPayRequired : error === "qr" ? t.promptPayQr : t.promptPayInvalid;
    default:
      return t[field];
  }
}
