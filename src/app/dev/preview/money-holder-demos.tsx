// SUC-43 the Money holder section of Trip settings (S17), for the design system preview (dev only).
import type { ReactNode } from "react";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import { MoneyHolderSection } from "@/app/(app)/trips/[tripId]/settings/_components/money-holder-section";

const account: MaskedReceivingMethod = { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5678" as MaskedPromptPayId, last4: "5678" };
const changeHref = "#money-holder";
const membersHref = "#money-holder";

function State({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      {children}
    </div>
  );
}

export function MoneyHolderDemos() {
  return (
    <>
      <State label="Money holder's view (Trip creator holds the money), locked after the first Payment">
        <MoneyHolderSection
          holder={{ name: "ต้น", isMe: true }}
          lockedOn="2026-12-05"
          account={account}
          changeHref={changeHref}
          membersHref={membersHref}
        />
      </State>

      <State label="Trip creator's view when someone else holds the money: no link, who can change it">
        <MoneyHolderSection holder={{ name: "แพร", isMe: false }} lockedOn="2026-12-05" account={account} membersHref={membersHref} />
      </State>

      <State label="Not locked yet: who holds the money links to Members">
        <MoneyHolderSection holder={{ name: "ต้น", isMe: true }} account={account} changeHref={changeHref} membersHref={membersHref} />
      </State>

      <State label="No Trip account set yet (Money holder's view, then anyone else's)">
        <MoneyHolderSection holder={{ name: "ต้น", isMe: true }} account={null} changeHref={changeHref} membersHref={membersHref} />
        <MoneyHolderSection holder={{ name: "แพร", isMe: false }} account={null} membersHref={membersHref} />
      </State>
    </>
  );
}
