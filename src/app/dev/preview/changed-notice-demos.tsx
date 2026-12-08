"use client";

// SUC-76 the "someone changed this" notices, for the design system preview (dev only): each message in
// Thai and English. One shows at a time, because the notice puts focus on its button as it appears.
import { useState } from "react";
import { Button } from "@/components/tp/button";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { locales, type Locale, type Strings } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { RecalculatedNotice } from "@/app/(app)/trips/[tripId]/settlement/_components/settlement-parts";

type Message = { id: string; label: string; notice: (s: Strings) => { title: string; body: string; action?: string } };

const MESSAGES: Message[] = [
  { id: "expense", label: "Pool expense edit sheet (expenses.changed)", notice: (s) => s.expenses.changed },
  { id: "advance", label: "Advance screens and sheets (advances.changed)", notice: (s) => s.advances.changed },
  { id: "transfer", label: "Transfer sheet (settlement.changed)", notice: (s) => s.settlement.changed },
  { id: "tryAgain", label: "Settlement screen and Trip home, reads disagreed (settlement.tryAgain)", notice: (s) => s.settlement.tryAgain },
  { id: "forbidden", label: "Members, invite, add, Money holder request, pending claims, join (members.errors.forbidden)", notice: (s) => s.members.errors.forbidden },
  {
    id: "blockedLate",
    label: "Delete account sheet (account.confirm.blockedLate)",
    notice: (s) => ({ title: s.account.blocked.title, body: s.account.confirm.blockedLate, action: s.account.confirm.blockedLateAction }),
  },
  {
    id: "receipt",
    label: "Receipt viewer, photo didn't load; the button retries the image (receipts.viewer.failedBody)",
    notice: (s) => ({ title: s.receipts.viewer.failed, body: s.receipts.viewer.failedBody, action: s.receipts.viewer.failedAction }),
  },
  { id: "closeTrip", label: "Close the Trip sheet: the footer carries the button (closeTrip.changed)", notice: (s) => ({ title: s.closeTrip.changed.title, body: s.closeTrip.changed.body }) },
];

export function ChangedNoticeDemos() {
  const [shown, setShown] = useState<{ id: string; locale: Locale } | null>(null);
  const message = MESSAGES.find((m) => m.id === shown?.id);
  return (
    <>
      <ul className="m-0 mt-3 grid list-none gap-2 p-0" lang="en">
        {MESSAGES.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-2 text-small">
            <span className="min-w-0 flex-1">{m.label}</span>
            {(["th", "en"] as const).map((locale) => (
              <Button key={locale} variant="ghost" size="sm" onClick={() => setShown({ id: m.id, locale })}>
                {locale}
              </Button>
            ))}
          </li>
        ))}
      </ul>
      <div className="mt-4 border-2 border-dashed border-line px-4 py-4" lang={shown?.locale}>
        {message && shown ? (
          // Keyed, so picking another message mounts it again and focus moves to its button.
          <ChangedNotice key={`${shown.id}-${shown.locale}`} {...message.notice(locales[shown.locale])} onRetry={() => {}} className="mt-0" />
        ) : (
          <p className="m-0 text-small text-ink-muted" lang="en">
            Pick a message and a language above. The button does nothing here.
          </p>
        )}
      </div>
      <div className="mt-4 grid gap-3">
        {(["th", "en"] as const).map((locale) => (
          <StringsProvider key={locale} locale={locale} strings={locales[locale]}>
            <div lang={locale}>
              <RecalculatedNotice on="2027-04-10" />
            </div>
          </StringsProvider>
        ))}
      </div>
      <p className="m-0 mt-2 text-small text-ink-muted" lang="en">
        settlement.recalculated: a notice with no button, above the transfer list.
      </p>
    </>
  );
}
