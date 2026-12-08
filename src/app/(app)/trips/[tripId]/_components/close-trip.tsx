"use client";

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Lock, RotateCw } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { CheckChoices } from "@/components/tp/choice";
import { Icon } from "@/components/tp/icon";
import { Pill } from "@/components/tp/pill";
import { Section } from "@/components/tp/section";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import type { Satang } from "@/domain/money";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { useReturnFocus } from "../collections/_components/return-focus";
import { useStrings } from "@/strings/client";

/** A Settlement transfer nobody has confirmed yet, as the close sheet lists it. Names already as the list shows them. */
export type CloseTripOpenTransfer = {
  transferId: string;
  /** "นุ่น", or "กองกลาง (แพรโอน)". */
  from: string;
  to: string;
  satang: Satang;
  /** sent: the payer tapped โอนแล้ว, the receiver hasn't confirmed. */
  status: "todo" | "sent";
};

/** `changed`: a transfer was confirmed or worked out again after the sheet opened. Nothing was closed. */
export type CloseTripResult = ActionResult | { ok: false; error: "changed" };
export type CloseTripAction = (state: CloseTripResult | null, formData: FormData) => Promise<CloseTripResult>;

export type CloseTripSectionProps = {
  /** The Trip creator. Everyone else sees one line once every transfer is received, and nothing before. */
  canClose: boolean;
  received: number;
  total: number;
  /** For everyone else's line. */
  creatorName: string;
  /** Opens CloseTripSheet (the page's `?close=1`). With canClose. */
  sheetHref?: string;
  /** The link's id, for focus to come back to on close. */
  openerId?: string;
};

/**
 * The end of the Settling phase on the Trip home, under the Settlement. The Trip creator gets "ปิดทริป":
 * the primary once every transfer is received, a quieter secondary before that, because closing early
 * is allowed but not the way to go.
 */
export function CloseTripSection({ canClose, received, total, creatorName, sheetHref, openerId }: CloseTripSectionProps) {
  const t = useStrings().closeTrip.section;
  const ready = received >= total;
  if (!canClose) {
    return ready ? (
      <p className="m-0 mt-space-5 flex items-start gap-2 text-body text-ink-muted">
        <Icon icon={Lock} className="mt-0.5 shrink-0" />
        {format(t.waiting, { name: creatorName })}
      </p>
    ) : null;
  }
  return (
    <Section title={t.title}>
      <p className="m-0 mt-1.5 text-body text-pretty">{ready ? t.ready : format(t.notReady, { left: total - received })}</p>
      {sheetHref ? (
        <Link
          id={openerId}
          href={sheetHref}
          scroll={false}
          className={cn(buttonVariants({ variant: ready ? "primary" : "secondary", block: true }), "mt-4")}
        >
          <Icon icon={Lock} />
          <span>{t.button}</span>
        </Link>
      ) : null}
    </Section>
  );
}

export type CloseTripSheetProps = {
  /** Sent as the form's hidden `tripId`. */
  tripId: string;
  /**
   * Sent as the hidden `version`: the Settlement as the sheet saw it, so the server can answer `changed`
   * when a transfer was confirmed or worked out again in between.
   */
  version?: string;
  /** Every transfer not received yet. Empty: the plain confirmation. */
  open: CloseTripOpenTransfer[];
  total: number;
  /**
   * Trip creator only (`forbidden` otherwise). With transfers open, the form sends `confirmUnsettled=1`
   * only once the box is ticked; the server must refuse a close with open transfers without it, and write
   * it to change history. On success the page renders the Closed Trip with the "ปิดทริปแล้ว" toast.
   */
  action: CloseTripAction;
  closeHref: string;
  openerId?: string;
};

/**
 * Close the Trip. With every transfer received: what changes for everyone, one press. With some open:
 * the open transfers by name and amount, what it means, and a box to tick before the button works.
 * Not a destructive style: nothing is deleted, but it can't be undone, so it says so.
 */
export function CloseTripSheet({ tripId, version, open, total, action, closeHref, openerId }: CloseTripSheetProps) {
  const t = useStrings().closeTrip;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, pending] = useActionState(action, null);
  const [agreed, setAgreed] = useState<string[]>([]);
  const formId = useId();
  const hintId = useId();

  const close = () => router.replace(closeHref, { scroll: false });
  const unsettled = open.length > 0;
  const ok = !unsettled || agreed.includes("agreed");
  const error = state?.ok === false ? state.error : null;
  const stuck = error === "changed" || error === "forbidden";

  const footer = stuck ? (
    error === "changed" ? (
      <Button variant="secondary" block icon={RotateCw} onClick={close}>
        {t.changed.action}
      </Button>
    ) : (
      <Button variant="secondary" block onClick={close}>
        {t.sheet.cancel}
      </Button>
    )
  ) : (
    <div className="grid gap-2">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <Button variant="secondary" onClick={close} className="px-4">
          {t.sheet.cancel}
        </Button>
        <Button
          type="submit"
          form={formId}
          icon={Lock}
          busy={pending}
          busyLabel={t.sheet.pending}
          disabled={!ok}
          aria-describedby={ok ? undefined : hintId}
          className="px-4"
        >
          {unsettled ? t.unsettled.confirm : t.sheet.confirm}
        </Button>
      </div>
      {ok ? null : (
        <p id={hintId} className="m-0 text-center text-small text-ink-muted">
          {t.unsettled.agreeFirst}
        </p>
      )}
    </div>
  );

  return (
    <Sheet open onOpenChange={(next) => !next && close()} title={unsettled ? t.unsettled.title : t.sheet.title} footer={footer}>
      <form id={formId} action={formAction}>
        <input type="hidden" name="tripId" value={tripId} />
        {version ? <input type="hidden" name="version" value={version} /> : null}
        {unsettled && ok ? <input type="hidden" name="confirmUnsettled" value="1" /> : null}

        {error === "changed" ? <Banner live="alert" title={t.changed.title} body={t.changed.body} className="mt-2" /> : null}
        {error === "forbidden" ? <Banner live="alert" title={t.forbidden} className="mt-2" /> : null}
        {error && !stuck ? <Banner live="alert" title={t.failed} className="mt-2" /> : null}

        {unsettled ? (
          <>
            <p className="m-0 mt-2 text-body font-semibold">{format(t.unsettled.lead, { left: open.length, total })}</p>
            <ul className="m-0 mt-2 grid list-none border-y-2 border-ink p-0">
              {open.map((x) => (
                <li key={x.transferId} className="flex items-center gap-3 border-b border-line py-2.5 last:border-b-0">
                  <span className="min-w-0 flex-1 text-[15px] leading-[1.35] font-semibold">{format(t.unsettled.row, { from: x.from, to: x.to })}</span>
                  <Amount satang={x.satang} size="sm" />
                  <Pill variant={x.status === "sent" ? "wait" : "unpaid"}>
                    {t.status[x.status]}
                  </Pill>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <ul className="m-0 mt-3 grid list-none gap-2.5 p-0 text-body">
          {(unsettled ? [...t.unsettled.points, t.sheet.points[3]] : t.sheet.points).map((point) => (
            <li key={point} className="flex items-start gap-2.5">
              <Icon icon={Check} size={18} className="mt-1 shrink-0" />
              <span className="text-pretty">{point}</span>
            </li>
          ))}
        </ul>

        {unsettled && !stuck ? (
          <CheckChoices
            label={t.unsettled.agree}
            layout="list"
            value={agreed}
            onValueChange={setAgreed}
            options={[{ value: "agreed", label: t.unsettled.agree, sub: t.unsettled.agreeSub }]}
            className="mt-4"
          />
        ) : null}
      </form>
    </Sheet>
  );
}
