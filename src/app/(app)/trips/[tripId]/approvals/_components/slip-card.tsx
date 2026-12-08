// One Slip in the S14 queue (ui-v1 `.slipcard`): the image beside what is owed, what the app could
// check, and the two actions. Reads the session's language through useStrings, on either side.
import Link from "next/link";
import { Check } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Pill } from "@/components/tp/pill";
import { buttonVariants } from "@/components/tp/button-variants";
import { formatTime } from "@/domain/dates";
import type { SlipToReview } from "@/server/data/slip-review";
import { format } from "@/strings/format";
import { useLocale, useStrings } from "@/strings/use-strings";
import { collectionLabel } from "../../collections/[collectionId]/slip/_components/slip-status";
import { SlipZoom } from "./slip-zoom";
import { slipBlocker, slipSenderName } from "./slip-blocker";

/** Element IDs of the card's buttons, so a closed sheet can hand focus back to the one that opened it. */
export const slipOpenerId = {
  confirm: (slipId: string) => `confirm-${slipId}`,
  reject: (slipId: string) => `reject-${slipId}`,
};

export type SlipCardProps = {
  slip: SlipToReview;
  /** "YYYY-MM-DD", Bangkok: times today show without the day. */
  today: string;
  confirmHref: string;
  rejectHref: string;
  /** False while a new Money holder is asked: nothing can be decided. */
  canDecide: boolean;
};

/** A warning the holder must act on: a tomato pill and the words, never colour alone. */
function Warning({ label, help }: { label: string; help: string }) {
  return (
    <>
      {/* Wraps: a long label must not push a 320px screen sideways. */}
      <Pill variant="alert" className="mt-2 h-auto min-h-7 max-w-full py-1 leading-snug whitespace-normal">
        {label}
      </Pill>
      <p className="m-0 mt-1.5 text-small">{help}</p>
    </>
  );
}

export function SlipCard({ slip, today, confirmHref, rejectHref, canDecide }: SlipCardProps) {
  const locale = useLocale();
  const strings = useStrings();
  const t = strings.approvals;
  const name = slipSenderName(slip, t);
  const blocker = slipBlocker(slip);
  const where = slip.collection ? collectionLabel(slip.collection.number, slip.collection.name ?? undefined, strings.slip) : t.noCollection;
  return (
    <article className="mt-3 border-t-2 border-ink pt-3 first:border-t-0">
      <div className="grid grid-cols-[auto_1fr] items-start gap-3">
        <SlipZoom src={slip.imageSrc} alt={format(t.slipAlt, { name })} />
        <div className="min-w-0">
          <p className="m-0 [overflow-wrap:anywhere]">
            <b>{name}</b> · {where}
          </p>
          {slip.collection ? (
            <p className="m-0 my-1">
              <Amount satang={slip.owedSatang} size="inline" />
            </p>
          ) : null}
          <p className="m-0 text-small text-ink-muted">{format(t.sent, { time: formatTime(slip.sentAt, today, locale) })}</p>

          {blocker === "earlierHolder" ? (
            <Warning label={t.earlierHolder} help={t.earlierHolderHelp} />
          ) : blocker === "removedMember" ? (
            <Warning label={t.removedMember} help={t.removedMemberHelp} />
          ) : blocker === "settling" ? (
            <Warning label={t.settling} help={t.settlingHelp} />
          ) : (
            <>
              {slip.isUnchecked ? (
                <Warning label={t.qrUnreadable} help={t.qrUnreadableHelp} />
              ) : (
                <>
                  <Pill icon={Check} className="mt-2">
                    {t.qrOk}
                  </Pill>
                  <p className="m-0 mt-1.5 text-small text-ink-muted">{t.qrOkHelp}</p>
                </>
              )}
              {slip.holderChanged ? <Warning label={t.holderChanged} help={t.holderChangedHelp} /> : null}
              {!slip.collection ? <p className="m-0 mt-1.5 text-small">{format(t.noCollectionHelp, { name })}</p> : null}
            </>
          )}
        </div>
      </div>
      {canDecide ? (
        <div className="mt-3.5 grid grid-cols-2 gap-3">
          <Link id={slipOpenerId.reject(slip.slipId)} href={rejectHref} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            {t.reject}
          </Link>
          {blocker ? null : (
            <Link id={slipOpenerId.confirm(slip.slipId)} href={confirmHref} className={buttonVariants({ size: "sm" })}>
              {t.received}
            </Link>
          )}
        </div>
      ) : null}
    </article>
  );
}
