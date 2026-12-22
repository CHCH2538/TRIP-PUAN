"use client";

import { useActionState, useCallback, useEffect, useId, useRef, useState } from "react";
import { ShieldAlert, Unplug } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { List, ListRow } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import { ResultState } from "@/components/tp/result-state";
import { Sheet } from "@/components/tp/sheet";
import { Toast } from "@/components/tp/toast";
import type { FormAction } from "../../../trips/[tripId]/collections/_components/types";
import type { WriteBox } from "@/server/oauth/scopes";
import { format } from "@/strings/format";
import { useText } from "@/strings/text";
import { claudeConnection as thClaudeConnection } from "@/strings/th/claude-connection";

/** One live connection, as the page lists it. Dates come in already formatted (Thai or English). */
export type ClaudeConnectionItem = {
  /** The grant ID: the Disconnect form sends it as `grantId`. */
  id: string;
  /** Our own name for a known app (Claude, ChatGPT), never the client's `client_name`. Null: the host stands alone. */
  name: string | null;
  /** The client_id URL's host (claude.ai, chatgpt.com). */
  host: string;
  /** "3 ธ.ค." */
  connectedOn: string;
  /** null: no token was ever used ("ยังไม่เคยใช้"). */
  lastUsed: string | null;
  /** The write boxes ticked for it, in the consent page's order (SUC-89): one pill each. Empty: "view only". */
  boxes: readonly WriteBox[];
  /**
   * An unverified app (SUC-90): the row shows its host alone (`name` is null, and what the app calls
   * itself is never shown here), the "unverified" pill, and when the connection ends.
   */
  unverified?: boolean;
  /** "5 ม.ค.": when an unverified app's connection ends (30 days after Allow). */
  expires?: string | null;
};

export type ClaudeConnectionsProps = {
  /** The signed-in person's own live connections, newest first. Empty: the how-to empty state. */
  connections: ClaudeConnectionItem[];
  /**
   * The Disconnect Server Action. Each row's form sends one field, `grantId`. `{ ok: true }` (after
   * revalidating /account/claude, so the row is gone in the same render) shows the "Disconnected"
   * toast and moves focus to the lead line; any error stays in the open sheet as a Banner.
   */
  disconnectAction: FormAction;
  /** Shows the "Disconnected" toast on arrival, for a page reached by redirect after a Disconnect. */
  justDisconnected?: boolean;
  /** Opens this connection's confirm sheet on arrival (`?disconnect=<id>`). Previews and deep links. */
  confirmId?: string;
  /**
   * A listed connection ticked the single write box of before SUC-89 and reads only now: the notice
   * that says so shows above the list, until that connection is disconnected or runs out.
   */
  lostWrite?: boolean;
};

function nameOf(c: ClaudeConnectionItem) {
  return c.name ?? c.host;
}

function ConnectionRow({ connection: c, action, startOpen }: { connection: ClaudeConnectionItem; action: FormAction; startOpen: boolean }) {
  const t = useText("claudeConnection", thClaudeConnection).settings;
  const formId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // Done but still listed (a preview, or before the page's new render): close the sheet.
  const rowAction: FormAction = async (prev, formData) => {
    const result = await action(prev, formData);
    if (result.ok) setOpen(false);
    return result;
  };
  const [state, formAction, isPending] = useActionState(rowAction, null);
  const title = c.name ? `${c.name} · ${c.host}` : c.host;

  // Opened from the URL: focus the row's button first, then open on the next frame, so the sheet
  // records the button as its opener and hands focus back to it on close (WCAG 2.4.3).
  useEffect(() => {
    if (!startOpen) return;
    button.current?.focus();
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [startOpen]);

  return (
    <>
      <ListRow
        title={title}
        sub={
          <>
            {/* Each phrase stays whole: a line breaks at the dot, never inside a date. */}
            <span className="whitespace-nowrap">{format(t.connectedOn, { date: c.connectedOn })}</span> ·{" "}
            <span className="whitespace-nowrap">{c.lastUsed ? format(t.lastUsed, { date: c.lastUsed }) : t.neverUsed}</span>
            {c.unverified && c.expires ? (
              <>
                {" "}
                · <span className="whitespace-nowrap">{format(t.expires, { date: c.expires })}</span>
              </>
            ) : null}
            {/* Disconnect sits on the pill row, so the name and dates get the full width at 375px. */}
            <span className="mt-1.5 flex items-center justify-between gap-3">
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                {c.unverified ? (
                  <Pill variant="alert" icon={ShieldAlert}>
                    {t.unverified}
                  </Pill>
                ) : null}
                <Pill variant="line" className="text-ink">
                  {c.boxes.length > 0 ? t.read : t.readOnly}
                </Pill>
                {c.boxes.map((box) => (
                  <Pill key={box} variant="line" className="text-ink">
                    {t.boxes[box]}
                  </Pill>
                ))}
              </span>
              <Button ref={button} type="button" variant="secondary" size="sm" className="shrink-0 whitespace-nowrap" aria-label={`${t.disconnect} ${title}`} onClick={() => setOpen(true)}>
                {t.disconnect}
              </Button>
            </span>
            {/* The sheet's danger button submits this form through form=; it holds only the grant id. */}
            <form id={formId} action={formAction} className="hidden">
              <input type="hidden" name="grantId" value={c.id} />
            </form>
          </>
        }
      />
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={format(t.confirm.title, { name: nameOf(c) })}
        footer={
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Button variant="secondary" className="px-4" disabled={isPending} onClick={() => setOpen(false)}>
              {t.confirm.cancel}
            </Button>
            <Button type="submit" form={formId} variant="danger" icon={Unplug} busy={isPending} busyLabel={t.disconnecting} className="px-4">
              {t.confirm.submit}
            </Button>
          </div>
        }
      >
        {state?.ok === false ? <Banner live="alert" title={t.disconnectFailed} className="mt-2" /> : null}
        <p className="m-0 mt-2 text-body font-semibold [overflow-wrap:anywhere]">{title}</p>
        {c.unverified ? <p className="m-0 mt-1 text-small text-ink-muted">{t.unverified}</p> : null}
        <p className="m-0 mt-1 text-body text-pretty">{format(t.confirm.body, { name: nameOf(c) })}</p>
      </Sheet>
    </>
  );
}

/**
 * /account/claude under its TopBar (SUC-29, SUC-90): the lead line, then one row per connected AI app (name and
 * host, when connected and last used, a round scope pill in words, and Disconnect), or the empty
 * state that says how to connect. Disconnect asks once in a sheet; the confirm is the danger button.
 * Only the signed-in person's own connections are ever passed in.
 */
export function ClaudeConnections({ connections, disconnectAction, justDisconnected = false, confirmId, lostWrite = false }: ClaudeConnectionsProps) {
  const t = useText("claudeConnection", thClaudeConnection).settings;
  const lead = useRef<HTMLParagraphElement>(null);
  const [done, setDone] = useState(justDisconnected);
  const [focusTick, setFocusTick] = useState(0);

  // The row unmounts with the new render, so success is caught here, where it stays mounted.
  const action = useCallback<FormAction>(
    async (state, formData) => {
      const result = await disconnectAction(state, formData);
      if (result.ok) {
        setDone(true);
        setFocusTick((n) => n + 1);
      }
      return result;
    },
    [disconnectAction],
  );

  // The row and its sheet are gone: focus would drop to the page, so it goes to the lead line. Two
  // timers, to land after Radix hands focus back (as useReturnFocus); a row still listed keeps it.
  useEffect(() => {
    if (focusTick === 0) return;
    let inner: ReturnType<typeof setTimeout> | undefined;
    const outer = setTimeout(() => {
      inner = setTimeout(() => {
        const active = document.activeElement;
        if (!active || active === document.body) lead.current?.focus();
      });
    });
    return () => {
      clearTimeout(outer);
      clearTimeout(inner);
    };
  }, [focusTick]);

  const hideToast = useCallback(() => setDone(false), []);

  return (
    <>
      <p ref={lead} tabIndex={-1} className="m-0 mt-1 text-body text-ink-muted outline-none">
        {t.lead}
      </p>
      {lostWrite ? <Banner variant="info" title={t.lostWrite.title} body={t.lostWrite.body} className="mt-space-4" /> : null}
      {connections.length === 0 ? (
        <ResultState icon={Unplug} title={t.empty.title} body={t.empty.body} />
      ) : (
        <List className="mt-space-4">
          {connections.map((c) => (
            <ConnectionRow key={c.id} connection={c} action={action} startOpen={c.id === confirmId} />
          ))}
        </List>
      )}
      <Toast message={done ? t.disconnected : undefined} onDismiss={hideToast} />
    </>
  );
}
