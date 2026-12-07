import { useCallback, useEffect, useRef, useState } from "react";
import { isRedirectError } from "next/dist/client/components/redirect-error";

/**
 * SUC-78: when a new version goes live while a form is open, the Server Action is gone, the call
 * throws, and the error screen reloads the page. A form writes what was typed to sessionStorage
 * before it calls the action, and the reloaded page puts it back once.
 *
 * Privacy: the caller names the fields to keep (an allow-list; never a whole FormData), and a
 * deny-list here is a second guard. Money identifiers (PromptPay, bank accounts), phone numbers,
 * tokens and pictures are never written. sessionStorage only: it ends with the tab. Nothing here throws,
 * because LINE's in-app browser can block or fill storage.
 */

export const DRAFT_MAX_AGE_MS = 10 * 60 * 1000;

const PREFIX = "tp-draft:";

/** A saved field: text, or a list of text (the chosen Members). */
export type DraftValue = string | string[];
export type DraftValues = Record<string, DraftValue>;

/** Names that are never kept, whatever the caller allows. Matched anywhere in the name, any case. */
const DENIED = /promptpay|account|bank|phone|mobile|token|secret|password|passcode|slip|receipt|file|image|photo|idcard|nationalid|cardnumber/i;

export const isDeniedField = (name: string) => DENIED.test(name);

export const draftKey = (formKey: string) => `${PREFIX}${formKey}:${window.location.pathname}`;

function store(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

const isDraftValue = (value: unknown): value is DraftValue =>
  typeof value === "string" || (Array.isArray(value) && value.every((v) => typeof v === "string"));

/** Only allowed, not denied, and only text: anything else is left out. */
function allowed(allow: readonly string[], values: Record<string, unknown>): DraftValues {
  const kept: DraftValues = {};
  for (const name of allow) {
    const value = values[name];
    if (!isDeniedField(name) && Object.hasOwn(values, name) && isDraftValue(value)) kept[name] = value;
  }
  return kept;
}

/** Writes what the person typed. Call it before calling the Server Action, so it is kept when the call throws. */
export function saveDraft(formKey: string, allow: readonly string[], values: Record<string, unknown>): void {
  try {
    const kept = allowed(allow, values);
    if (Object.keys(kept).length === 0) return;
    store()?.setItem(draftKey(formKey), JSON.stringify({ savedAt: Date.now(), values: kept }));
  } catch {
    // Full or blocked: the form works as it did before.
  }
}

export function clearDraft(formKey: string): void {
  try {
    store()?.removeItem(draftKey(formKey));
  } catch {
    // Blocked.
  }
}

/** Drops every draft that is 10 minutes old or can't be read. */
function sweep(storage: Storage) {
  const now = Date.now();
  for (const key of Object.keys(storage).filter((k) => k.startsWith(PREFIX))) {
    try {
      const savedAt = (JSON.parse(storage.getItem(key) ?? "null") as { savedAt?: unknown } | null)?.savedAt;
      if (typeof savedAt === "number" && now - savedAt >= 0 && now - savedAt < DRAFT_MAX_AGE_MS) continue;
    } catch {
      // Not JSON: dropped below.
    }
    storage.removeItem(key);
  }
}

/**
 * The error screen's check (SUC-78): a form on this page kept what was typed, under 10 minutes ago, so
 * the reload will bring it back. False when storage is blocked or nothing was kept. Reads only the time.
 */
export function hasDraftForPage(): boolean {
  try {
    const storage = store();
    if (!storage) return false;
    const suffix = `:${window.location.pathname}`;
    const now = Date.now();
    return Object.keys(storage).some((key) => {
      if (!key.startsWith(PREFIX) || !key.endsWith(suffix)) return false;
      const savedAt = (JSON.parse(storage.getItem(key) ?? "null") as { savedAt?: unknown } | null)?.savedAt;
      return typeof savedAt === "number" && now - savedAt >= 0 && now - savedAt < DRAFT_MAX_AGE_MS;
    });
  } catch {
    return false;
  }
}

/** The draft for this form on this page, if it is under 10 minutes old. Restore once: reading it deletes it. */
export function takeDraft(formKey: string, allow: readonly string[]): DraftValues | null {
  try {
    const storage = store();
    if (!storage) return null;
    const key = draftKey(formKey);
    const raw = storage.getItem(key);
    storage.removeItem(key);
    sweep(storage);
    if (!raw) return null;
    const draft = JSON.parse(raw) as { savedAt?: unknown; values?: unknown };
    if (typeof draft.savedAt !== "number" || Date.now() - draft.savedAt >= DRAFT_MAX_AGE_MS) return null;
    if (typeof draft.values !== "object" || draft.values === null) return null;
    const kept = allowed(allow, draft.values as Record<string, unknown>);
    return Object.keys(kept).length > 0 ? kept : null;
  } catch {
    return null;
  }
}

/**
 * For a form. On mount it takes the draft, once, and hands it to `onRestore`, which puts the values
 * back into the form's own state; `restored` then shows the form's one line. `save` before the
 * action, `clear` when the action has answered. `allow` should be a constant array.
 */
export function useSkewDraft(formKey: string, allow: readonly string[], onRestore: (values: DraftValues) => void) {
  const [restored, setRestored] = useState(false);
  // The latest way to put a draft back: the form's own state, then the one line. Kept in a ref so the
  // take-once effect below runs on mount (and on a new form or page) only, not on every render.
  const restore = useRef((values: DraftValues) => {
    onRestore(values);
    setRestored(true);
  });
  useEffect(() => {
    restore.current = (values) => {
      onRestore(values);
      setRestored(true);
    };
  });
  // sessionStorage exists only in the browser, so the draft is read after mount (a lazy useState would
  // differ between the server's HTML and the first client render).
  useEffect(() => {
    const values = takeDraft(formKey, allow);
    if (values) restore.current(values);
  }, [formKey, allow]);
  const save = useCallback((values: Record<string, unknown>) => saveDraft(formKey, allow, values), [formKey, allow]);
  const clear = useCallback(() => clearDraft(formKey), [formKey]);
  /**
   * Saves, calls the action, and clears once the server has answered. A create action that worked ends in
   * redirect(), which rejects here: that is an answer too, so the draft is cleared before it goes on (a
   * draft left behind would refill the next blank form and invite a duplicate). Any other throw, such as
   * the Server Action gone after a deploy, keeps the draft for the reload.
   */
  const run = useCallback(
    async <T,>(values: Record<string, unknown>, call: () => Promise<T>): Promise<T> => {
      saveDraft(formKey, allow, values);
      try {
        const result = await call();
        clearDraft(formKey);
        return result;
      } catch (error) {
        if (isRedirectError(error)) clearDraft(formKey);
        throw error;
      }
    },
    [formKey, allow],
  );
  return { restored, save, clear, run };
}
