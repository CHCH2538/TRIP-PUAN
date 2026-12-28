// S10 sent, verified and rejected: the viewer's Slip as the server knows it. A server component
// (client leaf: CelebrateOnce). SlipSender also renders it right after a Slip is sent.
import Link from "next/link";
import { Check, Clock, ScanLine, X } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Icon } from "@/components/tp/icon";
import { Pill } from "@/components/tp/pill";
import { Reason } from "@/components/tp/reason";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatBaht } from "@/domain/money";
import { hasOwnCollectionName } from "@/domain/collection-name";
import { format } from "@/strings/format";
import type { Strings } from "@/strings";
import { CelebrateOnce } from "./celebrate-once";
import { formatTime } from "@/domain/dates";
import { SlipDetails, SlipGlyph, SlipResult, SlipThumb } from "./slip-result";
import { safeSlipSrc } from "./safe-slip-src";
import type { SlipContext, SlipState } from "./types";
import { useLocale, useText } from "@/strings/text";
import { slip as thSlip } from "@/strings/th/slip";

export type SlipStatusProps = SlipContext & {
  slip: Exclude<SlipState, { status: "none" }>;
  /** Rejected → "ส่งสลิปใหม่": this route with ?new=1. */
  newSlipHref: string;
  /** SlipSender only: the picked file's object URL, shown while the page has no imageSrc yet. */
  localPreviewSrc?: string;
};

// SUC-30: the Thai default for `t` stays only until approvals (SUC-22) passes the viewer's.
export function collectionLabel(collectionNumber: number, collectionName: string | undefined, t: Strings["slip"] = thSlip): string {
  return hasOwnCollectionName(collectionName, collectionNumber) ? collectionName!.trim() : format(t.collection, { number: collectionNumber });
}

export function SlipStatus({ slip, newSlipHref, localPreviewSrc, ...context }: SlipStatusProps) {
  const locale = useLocale();
  const t = useText("slip", thSlip);
  const holder = context.holder.displayName;
  const collection = collectionLabel(context.collectionNumber, context.collectionName, t);
  const backToTrip = (primary: boolean) => (
    <Link href={context.tripHref} className={buttonVariants({ variant: primary ? "primary" : "secondary", block: true })}>
      {t.backToTrip}
    </Link>
  );

  if (slip.status === "waiting") {
    const raw = slip.imageSrc ?? localPreviewSrc;
    const src = raw ? safeSlipSrc(raw) : null;
    return (
      <SlipResult
        visual={<SlipGlyph ring="dash" icon={Clock} />}
        title={format(t.waitingTitle, { name: holder })}
        body={format(t.waitingBody, { name: holder })}
        actions={backToTrip(true)}
      >
        <div className="mt-2.5 flex justify-center">
          <Pill variant="wait">{t.waitingPill}</Pill>
        </div>
        {slip.isUnchecked ? (
          <p className="m-0 mt-4 flex items-start gap-2.5 border-l-4 border-ink bg-surface-raised px-3.5 py-3 text-[14px] leading-normal font-medium">
            <Icon icon={ScanLine} className="mt-0.5" />
            {format(t.unchecked, { name: holder })}
          </p>
        ) : null}
        <SlipDetails
          rows={[
            { label: t.kvCollection, value: collection },
            { label: t.kvSent, value: formatTime(slip.sentAt, context.today, locale) },
            ...(src ? [{ label: t.kvSlip, value: <span className="flex justify-end"><SlipThumb src={src} alt={format(t.sentAlt, { collection })} size="sm" /></span> }] : []),
          ]}
        />
      </SlipResult>
    );
  }

  if (slip.status === "confirmed") {
    const isPaid = slip.remainingSatang <= 0;
    return (
      <SlipResult
        visual={isPaid ? <CelebrateOnce slipId={slip.slipId} stamp={t.stamp} /> : <SlipGlyph ring="solid" icon={Check} />}
        title={format(t.confirmedTitle, { name: holder })}
        body={
          <>
            <Amount satang={slip.satang} size="inline" className="font-bold text-ink" />{" "}
            {format(t.confirmedBody, { time: formatTime(slip.confirmedAt, context.today, locale) })}
          </>
        }
        actions={
          isPaid ? (
            backToTrip(true)
          ) : (
            <>
              <Link href={context.payHref} className={buttonVariants({ block: true })}>
                {t.payRest}
              </Link>
              {backToTrip(false)}
            </>
          )
        }
      >
        <SlipDetails
          rows={[
            { label: t.kvTo, value: format(t.holder, { name: holder }) },
            { label: t.kvCollection, value: collection },
            {
              label: t.kvStatus,
              value: isPaid ? (
                <Pill variant="paid">{t.statusPaid}</Pill>
              ) : (
                <Pill variant="unpaid" className="h-auto min-h-7 py-1 whitespace-normal">
                  {format(t.statusPartial, { amount: formatBaht(slip.remainingSatang) })}
                </Pill>
              ),
            },
          ]}
        />
      </SlipResult>
    );
  }

  // The Member who rejected it, who may no longer be the Money holder or in the Trip. With no name
  // known, nobody is named: never the current Money holder, who may not have rejected it.
  const decider = slip.byName?.trim() ?? holder;
  return (
    <SlipResult
      visual={<SlipGlyph tone="err" icon={X} />}
      title={t.rejectedTitle}
      body={decider ? format(t.rejectedBody, { name: decider }) : t.rejectedBodyNoName}
      actions={
        <>
          <Link href={newSlipHref} className={buttonVariants({ block: true })}>
            {t.sendNew}
          </Link>
          {backToTrip(false)}
        </>
      }
    >
      <Reason
        name={decider}
        text={slip.reason}
        heading={!decider ? t.reasonNoName : decider === holder ? undefined : format(t.reasonFromEarlier, { name: decider })}
      />
      <p className="m-0 mt-2 text-small text-ink-muted">
        {format(t.rejectedAt, { time: formatTime(slip.rejectedAt, context.today, locale) })}
      </p>
      <p className="m-0 mt-2 text-small text-ink-muted">{format(t.rejectedHelp, { name: holder })}</p>
    </SlipResult>
  );
}
