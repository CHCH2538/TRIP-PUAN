"use client";

import { useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice, type ChangedNoticeProps } from "@/components/tp/changed-notice";
import { FreshSignInRoute, freshSignInIntro, freshSignInTitle, type FreshSignInPanel } from "@/components/tp/fresh-sign-in";
import { Section } from "@/components/tp/section";
import { Toast } from "@/components/tp/toast";
import { format } from "@/strings/format";
import { emptyPromptPayEntry, tripAccountSent, type AccountChoice, type PromptPayEntry, type ReadQr } from "../../../_components/promptpay-entry";
import { readQrInBrowser } from "../../../_components/read-qr";
import { promptPayIdOf, TripAccountChoice, TypedAccountReadBack } from "../../../_components/trip-account-choice";
import { acceptMoneyHolderAction, declineMoneyHolderRequestAction } from "../actions";
import { useText } from "@/strings/text";
import { members as thMembers } from "@/strings/th/members";
import { myPromptPay as thMyPromptPay } from "@/strings/th/my-promptpay";
import { reauth as thReauth } from "@/strings/th/reauth";
import { receivingAccount as thReceivingAccount } from "@/strings/th/receiving-account";

type Props = {
  tripId: string;
  /** Who asked (the Trip creator) and who holds the money now, names only; null when nobody asked. */
  request: { requestedBy: string; currentHolder: string } | null;
  /**
   * The asked Member's own Personal account in a few words, masked. Leave out when none is saved: "use my
   * Personal account" is not offered. Its number never comes here: the server copies it on accept.
   */
  personalAccount?: string;
  /** A fresh LINE sign-in that comes back to this screen (fresh-sign-in.ts, built on the server). */
  reauthHref: string;
  /**
   * SUC-62, from the server (`freshSignInRetryFor`): the phone fallback panel (shown straight away: the
   * last one-tap try came back unproven) or the desktop one (after a refused accept, like one tap).
   */
  notProven?: FreshSignInPanel;
  /** Reads a picked QR picture in the browser (SUC-48). */
  readQr?: ReadQr;
};

/**
 * S16 prompt for the Member the Trip creator asked to become Money holder (SUC-86, designer 12288). They
 * choose the Trip account, a copy of their own Personal account or a separate one for this Trip, and
 * accept; nothing changes until they do, and they can't accept before an account is chosen. A separate
 * account they typed is read back in full first (SUC-87's sheet). The account goes to the server only,
 * never into a URL; with "use my Personal account" the request carries the choice alone. Stays mounted
 * with no request so its toast outlives the refresh that removes the prompt.
 */
export function HolderRequest({ tripId, request, personalAccount, reauthHref, notProven, readQr = readQrInBrowser }: Props) {
  const t = {
    members: useText("members", thMembers),
    receivingAccount: useText("receivingAccount", thReceivingAccount),
    reauth: useText("reauth", thReauth),
    myPromptPay: useText("myPromptPay", thMyPromptPay),
  };
  const r = t.members.request;
  // Dropped when the server says there is no Personal account to copy any more.
  const [personal, setPersonal] = useState(personalAccount);
  const [account, setAccount] = useState<AccountChoice>(personalAccount ? "personal" : "separate");
  const [entry, setEntry] = useState<PromptPayEntry>(emptyPromptPayEntry);
  const [reading, setReading] = useState(false);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | ChangedNoticeProps | null>(null);
  const [toast, setToast] = useState("");
  /** Accepting sets where Pool money goes: refused (`reauth`) on a LINE sign-in too old (SUC-48). */
  const [needsLine, setNeedsLine] = useState(notProven?.panel === "fallback");
  const [pending, startTransition] = useTransition();
  /** Which answer is being sent: only that button spins, the other waits. */
  const [running, setRunning] = useState<"accept" | "decline" | null>(null);
  const busyProps = (which: "accept" | "decline") =>
    pending && running ? (running === which ? { busy: true } : { busy: false, disabled: true }) : { busy: false };

  const typed = promptPayIdOf(entry);
  const chosen = account === "personal" || typed !== null;

  const send = () => {
    setRunning("accept");
    startTransition(async () => {
      const result = await acceptMoneyHolderAction({ tripId, ...tripAccountSent(account, entry) });
      setReading(false);
      if (result.ok) {
        setEntry(emptyPromptPayEntry);
        setToast(r.accepted);
        return;
      }
      const has = (code: string) => result.error === "invalid" && result.issues.some((issue) => issue.code === code);
      if (has("reauth")) setNeedsLine(true);
      else if (has("no_personal")) {
        // Removed since this screen loaded: the option goes, and a separate account is asked for.
        setPersonal(undefined);
        setAccount("separate");
        setFieldError(r.promptPayError);
      } else if (result.error === "invalid") {
        const message = has("unavailable") ? t.receivingAccount.unavailable : account === "separate" ? r.promptPayError : t.members.errors.failed;
        // The field is on the screen only for a separate account.
        if (account === "separate") setFieldError(message);
        else setError(message);
      } else setError(result.error === "forbidden" ? t.members.errors.forbidden : t.members.errors.failed);
    });
  };

  const accept = () => {
    if (!chosen) return;
    setError(null);
    // A QR was confirmed when it was read, and a Personal account shows masked: only typed digits are read back.
    if (account === "separate" && entry.kind === "typed") setReading(true);
    else send();
  };

  const decline = () => {
    setRunning("decline");
    startTransition(async () => {
      const result = await declineMoneyHolderRequestAction({ tripId });
      if (result.ok) setToast(r.declined);
      else setError(result.error === "forbidden" ? t.members.errors.forbidden : t.members.errors.failed);
    });
  };

  return (
    <>
      {request ? (
        <Section id="holder-request" title={format(r.title, { name: request.requestedBy })} className="mb-4">
          <p className="m-0 mt-2">{format(r.body, { holder: request.currentHolder })}</p>
          {typeof error === "string" ? (
            <Banner live="alert" title={error} className="mt-3" />
          ) : error ? (
            <ChangedNotice {...error} className="mt-3" />
          ) : null}
          {needsLine ? (
            <div className="mt-3 flex flex-col gap-3">
              <Banner
                variant="info"
                title={freshSignInTitle(t.reauth, notProven)}
                body={freshSignInIntro(t.reauth, "acceptHolder", notProven)}
              />
              <FreshSignInRoute t={t.reauth} startUrl={reauthHref} notProven={notProven} />
            </div>
          ) : null}
          <TripAccountChoice
            className="mt-4"
            account={account}
            onAccountChange={(next) => {
              setFieldError(undefined);
              setAccount(next);
            }}
            personalAccount={personal}
            promptPay={entry}
            onPromptPayChange={(value) => {
              setFieldError(undefined);
              setEntry(value);
            }}
            readQr={readQr}
            error={fieldError}
          />
          <p className="m-0 mt-4 border-l-4 border-ink px-4 py-1 text-[14px] leading-[1.45] font-medium text-pretty">{r.note}</p>
          <div className="mt-4 grid gap-3">
            <Button block icon={Check} {...busyProps("accept")} disabled={!chosen || busyProps("accept").disabled} onClick={accept}>
              {r.accept}
            </Button>
            <Button block variant="secondary" icon={X} {...busyProps("decline")} onClick={decline}>
              {r.decline}
            </Button>
          </div>
          {reading && typed ? (
            <TypedAccountReadBack
              id={typed}
              onClose={() => setReading(false)}
              confirm={
                <Button icon={Check} busy={pending && running === "accept"} busyLabel={t.myPromptPay.saving} className="px-4" onClick={send}>
                  {t.myPromptPay.confirm.ok}
                </Button>
              }
            />
          ) : null}
        </Section>
      ) : null}
      <Toast message={toast} onDismiss={() => setToast("")} />
    </>
  );
}
