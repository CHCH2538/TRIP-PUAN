"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock, RefreshCw, X } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { LazySheet, preloadSheet } from "@/components/tp/lazy-sheet";
import { Toast } from "@/components/tp/toast";
import { formatDayTime } from "@/domain/dates";
import type { RecentReceivingAccountChange, WaitingReceivingAccount } from "@/server/data/pool-wallets";
import { format } from "@/strings/format";
import { cancelReceivingAccountChangeAction } from "../[tripId]/promptpay/cancel-action";
import { useLocale, useText } from "@/strings/text";
import { receivingAccount as thReceivingAccount } from "@/strings/th/receiving-account";

export type ReceivingAccountStatusProps = {
  tripId: string;
  /** A new account waiting its 12 hours (getReceivingAccountStatusFor). */
  waiting: WaitingReceivingAccount | null;
  /** Else a change from the last 24 hours. */
  recent?: RecentReceivingAccountChange | null;
  /** On a screen with the Trip's TabBar (Trip home): the toast sits clear above it. */
  aboveTabBar?: boolean;
  className?: string;
};

/**
 * SUC-62 §4: where Pool money goes is changing, or just changed. Straight-edged, info tone, the status in
 * words, last 4 digits only. The Money holder and the Trip creator can cancel a waiting change (§4a);
 * every other Member is told who can (§4b). Stays mounted with nothing to show, so the toast after
 * cancelling outlives the refresh that removes the banner.
 */
export function ReceivingAccountStatus({ tripId, waiting, recent, aboveTabBar, className }: ReceivingAccountStatusProps) {
  const strings = { receivingAccount: useText("receivingAccount", thReceivingAccount) };
  const t = strings.receivingAccount;
  const locale = useLocale();
  const when = (iso: string) => formatDayTime(iso, locale);
  const [confirming, setConfirming] = useState(false);
  const [toast, setToast] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const canCancel = Boolean(waiting?.canCancel);
  // The sheet's code loads with the cancel button, not with every page this sits on (SUC-107).
  useEffect(() => {
    if (canCancel) preloadSheet();
  }, [canCancel]);

  const cancel = () =>
    startTransition(async () => {
      const result = await cancelReceivingAccountChangeAction(tripId).catch(() => null);
      setConfirming(false);
      setFailed(!result?.ok);
      if (result?.ok) return setToast(t.pending.cancelled);
      // "forbidden": nothing is left to cancel (it started, or someone else cancelled it). Anything else can work on a retry.
      setToast(result?.error === "forbidden" ? t.pending.cancelGone : t.pending.cancelFailed);
      // Show the real state under the toast.
      router.refresh();
    });

  let banner = null;
  if (waiting) {
    const values = { last4: waiting.last4, oldLast4: waiting.oldLast4, when: when(waiting.effectiveAt) };
    banner = waiting.canCancel ? (
      <div className={className}>
        <Banner
          variant="info"
          icon={Clock}
          title={t.pending.title}
          body={
            <>
              <span className="block">{format(t.pending.body, values)}</span>
              <span className="mt-1 block">{format(t.pending.by, { name: waiting.requestedByName, requestedAt: when(waiting.requestedAt) })}</span>
              <span className="mt-1 block">{t.pending.why}</span>
            </>
          }
        />
        {/* The action sits on the Banner's sun, outside its status region (as Trip home's Shortfall). */}
        <div className="bg-sun px-4 pb-3.5 pl-12 text-on-sun">
          <Button variant="secondary" size="sm" onClick={() => setConfirming(true)}>
            {t.pending.cancel}
          </Button>
        </div>
      </div>
    ) : (
      <Banner
        variant="info"
        icon={Clock}
        title={t.pending.member.title}
        body={
          <>
            <span className="block">{format(t.pending.member.body, values)}</span>
            <span className="mt-1 block">
              {waiting.holderIsCreator || !waiting.holderName
                ? format(t.pending.member.askOne, { name: waiting.holderName || waiting.creatorName })
                : format(t.pending.member.ask, { holder: waiting.holderName, creator: waiting.creatorName })}
            </span>
          </>
        }
        className={className}
      />
    );
  } else if (recent) {
    banner = (
      <Banner
        variant="info"
        icon={RefreshCw}
        title={format(t.changedBanner, { name: recent.name, last4: recent.last4, when: when(recent.changedAt) })}
        className={className}
      />
    );
  }

  return (
    <>
      {banner}
      {waiting?.canCancel && confirming ? (
        <LazySheet
          open
          onOpenChange={(open) => !open && !pending && setConfirming(false)}
          title={t.pending.sheet.title}
          footer={
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <Button variant="secondary" onClick={() => setConfirming(false)} disabled={pending} className="px-4">
                {t.pending.sheet.keep}
              </Button>
              <Button variant="danger" onClick={cancel} busy={pending} busyLabel={t.pending.sheet.busy} className="px-4">
                {t.pending.sheet.confirm}
              </Button>
            </div>
          }
        >
          <p className="m-0 mt-2 text-body">{format(t.pending.sheet.body, { oldLast4: waiting.oldLast4 })}</p>
        </LazySheet>
      ) : null}
      {/* Mounted while there is something to cancel, and kept while its line shows, so it is announced (Toast). */}
      {waiting?.canCancel || toast ? (
        <Toast message={toast} icon={failed ? X : undefined} onDismiss={() => setToast("")} aboveTabBar={aboveTabBar} />
      ) : null}
    </>
  );
}
