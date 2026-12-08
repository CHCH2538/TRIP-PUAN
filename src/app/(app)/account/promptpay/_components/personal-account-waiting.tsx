"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock, X } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Sheet } from "@/components/tp/sheet";
import { Toast } from "@/components/tp/toast";
import { formatDayTime } from "@/domain/dates";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import type { ActionResult } from "@/lib/action-result";
import { format } from "@/strings/format";
import { receivingMethodText } from "../../../trips/_components/receiving-method-text";
import { useLocale, useText } from "@/strings/text";
import { myPromptPay as thMyPromptPay } from "@/strings/th/my-promptpay";
import { receivingAccount as thReceivingAccount } from "@/strings/th/receiving-account";
import { banks as thBanks } from "@/strings/th/banks";

export type PersonalAccountWaitingProps = {
  /** The replaced Receiving method still waiting (getMyPersonalAccountFor), masked. null: nothing waits. */
  waiting: { method: MaskedReceivingMethod; effectiveAt: string } | null;
  /** The one payers are shown meanwhile, masked. null: none (it was removed first). */
  current: MaskedReceivingMethod | null;
  /** The Personal account's wait in hours, from receiving-account-delay.ts. */
  waitHours: number;
  /** Cancels the person's own waiting change. `nothing`: it had started already. */
  cancelAction: () => Promise<ActionResult<"cancelled" | "nothing">>;
  className?: string;
};

/**
 * SUC-87 (ADR 0008 §6, designer 12323): the person's own replaced Personal account is waiting. Info tone,
 * masked values only, with the cancel on the Banner's sun (as the Trip account's, SUC-62 §4a). Only the
 * person sees it, on a normal session. Stays mounted with nothing waiting, so the toast after cancelling
 * outlives the refresh that removes the banner.
 */
export function PersonalAccountWaiting({ waiting, current, waitHours, cancelAction, className }: PersonalAccountWaitingProps) {
  const strings = {
    myPromptPay: useText("myPromptPay", thMyPromptPay),
    receivingAccount: useText("receivingAccount", thReceivingAccount),
    banks: useText("banks", thBanks),
  };
  const t = strings.myPromptPay.wait;
  const p = strings.receivingAccount.pending;
  const locale = useLocale();
  const [confirming, setConfirming] = useState(false);
  const [toast, setToast] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const cancel = () =>
    startTransition(async () => {
      const result = await cancelAction().catch(() => null);
      setConfirming(false);
      const cancelled = result?.ok === true && result.data === "cancelled";
      setFailed(!cancelled);
      if (cancelled) return setToast(p.cancelled);
      // `nothing`: its time came and it is in use. Anything else can work on a retry.
      setToast(result?.ok ? p.cancelGone : p.cancelFailed);
      // Show the real state under the toast.
      router.refresh();
    });

  const hours = { hours: waitHours };
  return (
    <>
      {waiting ? (
        <div className={className}>
          <Banner
            variant="info"
            icon={Clock}
            title={format(t.title, hours)}
            body={
              <>
                <span className="block">
                  {format(current ? t.starts : t.startsNoOld, {
                    newMasked: receivingMethodText(waiting.method, strings),
                    when: formatDayTime(waiting.effectiveAt, locale),
                    ...(current ? { oldMasked: receivingMethodText(current, strings) } : {}),
                  })}
                </span>
                <span className="mt-1 block">{format(t.why, hours)}</span>
              </>
            }
          />
          {/* The action sits on the Banner's sun, outside its status region (as the Trip account's). */}
          <div className="bg-sun px-4 pb-3.5 pl-12 text-on-sun">
            <Button variant="secondary" size="sm" onClick={() => setConfirming(true)}>
              {t.cancel}
            </Button>
          </div>
        </div>
      ) : null}
      {waiting && confirming ? (
        <Sheet
          open
          onOpenChange={(open) => !open && !pending && setConfirming(false)}
          title={p.sheet.title}
          footer={
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <Button variant="secondary" onClick={() => setConfirming(false)} disabled={pending} className="px-4">
                {p.sheet.keep}
              </Button>
              <Button variant="danger" onClick={cancel} busy={pending} busyLabel={p.sheet.busy} className="px-4">
                {p.sheet.confirm}
              </Button>
            </div>
          }
        />
      ) : null}
      {/* Mounted while there is something to cancel, and kept while its line shows, so it is announced (Toast). */}
      {waiting || toast ? <Toast message={toast} icon={failed ? X : undefined} onDismiss={() => setToast("")} /> : null}
    </>
  );
}
