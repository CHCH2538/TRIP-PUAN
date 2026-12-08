import type { ActionResult } from "@/lib/action-result";
import { limits as thLimits } from "@/strings/th/limits";

/** Messages for one field, keyed by issue code. */
type CodeMessages = Readonly<Record<string, string>>;

export type FormErrors = {
  /** Field path → the message to show under that field. */
  fields: Map<string, string>;
  /** The one generic line for `failed` or `forbidden`, or the try-later line for `rate_limited`. */
  form?: string;
};

/**
 * Turns an ActionResult into messages by field path. `group` maps a path to its message table
 * (so every `amount.<memberId>` shares one table); unknown codes fall back to `other`.
 */
export function formErrors(
  state: ActionResult | null,
  messages: { other: string } & Readonly<Record<string, CodeMessages | string>>,
  failed: string,
  group: (path: string) => string = (path) => path,
  // SUC-30: the Thai default stays only until the Advance and approval sheets (SUC-22) pass the viewer's.
  tryLater: string = thLimits.tryLater,
): FormErrors {
  const fields = new Map<string, string>();
  if (!state || state.ok) return { fields };
  if (state.error === "rate_limited") return { fields, form: tryLater };
  if (state.error !== "invalid") return { fields, form: failed };
  for (const { path, code } of state.issues) {
    if (fields.has(path)) continue;
    const table = messages[group(path)];
    const message = typeof table === "object" ? table[code] : undefined;
    fields.set(path, message ?? messages.other);
  }
  return { fields };
}
