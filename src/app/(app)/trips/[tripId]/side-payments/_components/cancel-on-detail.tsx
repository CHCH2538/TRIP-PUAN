"use client";

import { useActionState } from "react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { format } from "@/strings/format";
import type { SidePaymentAction } from "../actions";
import { useText } from "@/strings/text";
import { sideExpenses as thSideExpenses } from "@/strings/th/side-expenses";
import { sidePayments as thSidePayments } from "@/strings/th/side-payments";

export type DetailCancel = { paymentId: string; step: number; senderName: string };

function One({ cancel, action, sideExpenseId }: { cancel: DetailCancel; action: SidePaymentAction; sideExpenseId: string }) {
  const t = { sidePayments: useText("sidePayments", thSidePayments), sideExpenses: useText("sideExpenses", thSideExpenses) };
  const [state, run, pending] = useActionState(action, null);
  const refused = state && !state.ok ? state.error : null;
  return (
    <form action={run} className="mt-3">
      <input type="hidden" name="paymentId" value={cancel.paymentId} />
      <input type="hidden" name="step" value={cancel.step} />
      {/* After the cancel, back on this Side expense (the receiver cancels here to edit it). */}
      <input type="hidden" name="origin" value="side-expense" />
      <input type="hidden" name="sideExpenseId" value={sideExpenseId} />
      <p className="m-0 mb-1 text-small text-ink-muted text-pretty">{format(t.sidePayments.cancel.receiverLine, { name: cancel.senderName })}</p>
      <Button type="submit" variant="secondary" block busy={pending} busyLabel={t.sidePayments.cancel.busy}>
        {format(t.sidePayments.cancel.receiverButton, { name: cancel.senderName })}
      </Button>
      {refused ? (
        <Banner
          live="alert"
          title={refused === "sent" ? format(t.sidePayments.cancel.refusedSent, { name: cancel.senderName }) : refused === "settlement_started" ? t.sidePayments.choose.settlementStarted : t.sideExpenses.failed}
          className="mt-3"
        />
      ) : null}
    </form>
  );
}

/**
 * SUC-85, on a locked Side expense: a payment someone chose but has not sent yet. Its receiver (the one who paid
 * the bill) may cancel it from here, to edit the bill. The action is the payment screen's own.
 */
export function CancelOnDetail({ cancels, action, sideExpenseId }: { cancels: DetailCancel[]; action: SidePaymentAction; sideExpenseId: string }) {
  return (
    <>
      {cancels.map((c) => (
        <One key={c.paymentId} cancel={c} action={action} sideExpenseId={sideExpenseId} />
      ))}
    </>
  );
}
