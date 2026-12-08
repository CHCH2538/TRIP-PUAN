"use client";

// SUC-48 fresh LINE sign-in before changing the receiving account (and SUC-54 deleting my account),
// for the design system preview (dev only). The LINE links point back at this block: nothing signs in.
import type { ReactNode } from "react";
import { FreshSignIn, FreshSignInDone } from "@/components/tp/fresh-sign-in";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import type { FormAction } from "@/app/(app)/trips/[tripId]/collections/_components/types";
import { ChangePromptPayForm } from "@/app/(app)/trips/_components/change-promptpay-form";
import type { ReadQr } from "@/app/(app)/trips/_components/promptpay-entry";

const TRIP_ACCOUNT: MaskedReceivingMethod = { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-5678" as MaskedPromptPayId, last4: "5678" };

const START = "#fresh-sign-in";
const CANCEL = "#fresh-sign-in";

const okAction: FormAction = async () => ({ ok: true, data: undefined });
const noQr: ReadQr = async () => ({ ok: false, reason: "no-qr" });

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

/** A phone-height screen body, so the buttons sit at the bottom as they do under the TopBar. */
function Screen({ children }: { children: ReactNode }) {
  return <div className="flex min-h-[600px] flex-col border-2 border-ink px-4">{children}</div>;
}

export function FreshSignInDemos() {
  return (
    <>
      <State label="change the receiving account, last sign-in older than 10 minutes: shown in place of the form">
        <Screen>
          <FreshSignIn reason="promptpay" startUrl={START} cancelHref={CANCEL} />
        </Screen>
      </State>

      <State label="back from LINE, backed out (error=cancelled): information, button stays">
        <Screen>
          <FreshSignIn reason="promptpay" startUrl={START} cancelHref={CANCEL} error="cancelled" />
        </Screen>
      </State>

      <State label="back from LINE, failed (error=failed): alert, button stays">
        <Screen>
          <FreshSignIn reason="promptpay" startUrl={START} cancelHref={CANCEL} error="failed" />
        </Screen>
      </State>

      <State label="SUC-62 phone fallback: the one-tap try came back unproven; the password route and 'no LINE password' sheet">
        <Screen>
          <FreshSignIn reason="promptpay" startUrl={START} cancelHref={CANCEL} notProven={{ panel: "fallback", passwordUrl: START }} />
        </Screen>
      </State>

      <State label="SUC-62 desktop, always (display only): LINE's screen leads with the QR code">
        <Screen>
          <FreshSignIn reason="myPromptPay" startUrl={START} cancelHref={CANCEL} notProven={{ panel: "desktop", passwordUrl: START }} />
        </Screen>
      </State>

      <State label="SUC-62 accept Money holder, one tap">
        <Screen>
          <FreshSignIn reason="acceptHolder" startUrl={START} cancelHref={CANCEL} />
        </Screen>
      </State>

      <State label="back from LINE, signed in: the banner over the change form, once">
        <Screen>
          <FreshSignInDone reason="promptpay" />
          <ChangePromptPayForm
            tripId="t1"
            current={TRIP_ACCOUNT}
            action={okAction}
            readQr={noQr}
            cancelHref={CANCEL}
          />
        </Screen>
      </State>

      <State label="SUC-54 delete my account, same gate">
        <Screen>
          <FreshSignIn reason="deleteAccount" startUrl={START} cancelHref={CANCEL} />
        </Screen>
      </State>

      <State label="SUC-54 back from LINE, signed in">
        <FreshSignInDone reason="deleteAccount" />
      </State>
    </>
  );
}
