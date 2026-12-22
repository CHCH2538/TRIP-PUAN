"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, History, MessageCircle, Receipt, Scale, Trash2, Users, Wallet, type LucideIcon } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Field } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatBaht } from "@/domain/money";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { useReturnFocus } from "../../collections/_components/return-focus";
import type { FormAction } from "../../collections/_components/types";
import { useText } from "@/strings/text";
import { noPool as thNoPool } from "@/strings/th/no-pool";
import { tripLifecycle as thTripLifecycle } from "@/strings/th/trip-lifecycle";

export type DeleteTripSheetProps = {
  /** Sent as the form's hidden `tripId`. */
  tripId: string;
  tripName: string;
  memberCount: number;
  /** What the Pool wallet holds now. */
  poolSatang: number;
  /** SUC-113: a no-pool Trip: what was logged goes, and there is no Pool log to name. */
  noPoolSpentSatang?: number;
  /** Any Member's Balance is not ฿0. Never which Member, never how much. */
  hasOpenBalance: boolean;
  /** Any money is recorded (a payment, a Slip, an expense): the sheet offers Archive first. */
  hasMoney: boolean;
  /** The archive sheet, for "เก็บทริปแทน". */
  archiveHref: string;
  /**
   * The Server Action. The form sends `tripId` and `name`, which the action checks again (trimmed,
   * NFC). `invalid` with path "name" when it does not match; `forbidden` for anyone but the Trip
   * creator. On success it redirects to My Trips with `?deletedTrip=1`, the "ลบทริปแล้ว" toast.
   */
  action: FormAction;
  /** Where closing or cancelling goes (Trip settings). */
  closeHref: string;
  openerId?: string;
};

/** How the typed name is compared with the Trip's: the same on the server. */
export const sameTripName = (typed: string, name: string) => typed.normalize("NFC").trim() === name.normalize("NFC").trim();

function Loss({ icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <li className="flex items-start gap-2.5">
      <Icon icon={icon} size={18} className="mt-1 shrink-0" />
      <span className="text-pretty">{children}</span>
    </li>
  );
}

/**
 * Delete a Trip: the one destructive action. Real numbers for what goes, an offer to archive instead
 * when money is recorded, and the Trip's name typed before the button wakes up. Calm, not alarming.
 */
export function DeleteTripSheet({
  tripId,
  tripName,
  memberCount,
  poolSatang,
  noPoolSpentSatang,
  hasOpenBalance,
  hasMoney,
  archiveHref,
  action,
  closeHref,
  openerId,
}: DeleteTripSheetProps) {
  const t = useText("tripLifecycle", thTripLifecycle);
  const d = t.delete;
  const np = useText("noPool", thNoPool);
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const [typed, setTyped] = useState("");
  const formId = useId();

  const forbidden = state?.ok === false && state.error === "forbidden";
  const mismatch = state?.ok === false && state.error === "invalid" && state.issues.some((i) => i.path === "name");
  const failed = state?.ok === false && !forbidden && !mismatch;
  const matches = sameTripName(typed, tripName);

  const closeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (forbidden) closeRef.current?.focus();
  }, [forbidden]);

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={d.title}
      footer={
        forbidden ? (
          <Link ref={closeRef} href={closeHref} replace scroll={false} className={buttonVariants({ variant: "secondary", block: true })}>
            {d.cancel}
          </Link>
        ) : (
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <Link href={closeHref} replace scroll={false} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
              {d.cancel}
            </Link>
            <Button
              type="submit"
              form={formId}
              variant="danger"
              icon={Trash2}
              disabled={!matches}
              busy={isPending}
              busyLabel={d.pending}
              className="px-4"
            >
              {d.confirm}
            </Button>
          </div>
        )
      }
    >
      <form
        id={formId}
        action={formAction}
        // Enter in the only field submits the form on its own: not before the name matches.
        onSubmit={(e) => {
          if (!matches) e.preventDefault();
        }}
      >
        <input type="hidden" name="tripId" value={tripId} />
        {forbidden ? <Banner live="alert" title={t.forbidden} className="mt-2" /> : null}
        {failed ? <Banner live="alert" title={d.failed} className="mt-2" /> : null}
        <p className="m-0 mt-2 text-body font-semibold">{d.lead}</p>
        <ul className="m-0 mt-2.5 grid list-none gap-2.5 p-0 text-body">
          <Loss icon={Users}>{format(d.members, { count: memberCount })}</Loss>
          {noPoolSpentSatang === undefined ? (
            <Loss icon={Wallet}>{format(d.pool, { amount: formatBaht(poolSatang) })}</Loss>
          ) : (
            <Loss icon={Receipt}>{format(np.deleteSpent, { amount: formatBaht(noPoolSpentSatang) })}</Loss>
          )}
          <Loss icon={noPoolSpentSatang === undefined ? Receipt : History}>{noPoolSpentSatang === undefined ? d.records : np.deleteRecords}</Loss>
          <Loss icon={Scale}>{hasOpenBalance ? d.openBalance : d.evenBalance}</Loss>
          <Loss icon={MessageCircle}>{d.lineGroup}</Loss>
        </ul>

        {hasMoney && !forbidden ? (
          <div className="mt-space-5 grid justify-items-start gap-1 bg-sun px-4 py-3.5 text-on-sun">
            <p className="m-0 text-[15px] leading-[1.35] font-bold">{d.offerTitle}</p>
            <p className="m-0 text-[14px] leading-[1.45] font-medium">{d.offerBody}</p>
            <Link
              href={archiveHref}
              replace
              scroll={false}
              className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}
            >
              <Icon icon={Archive} />
              {d.offerAction}
            </Link>
          </div>
        ) : null}

        {forbidden ? null : (
          <Field
            name="name"
            label={format(d.field, { name: tripName })}
            help={matches ? undefined : d.fieldHelp}
            error={mismatch && !matches ? d.mismatch : undefined}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="done"
            className="mt-space-5"
          />
        )}
      </form>
    </Sheet>
  );
}
