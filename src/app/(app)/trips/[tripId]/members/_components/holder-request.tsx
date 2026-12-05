"use client";

import { useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import {
  Banner,
  Button,
  ChangedNotice,
  Field,
  FreshSignInRoute,
  freshSignInIntro,
  freshSignInTitle,
  Section,
  Toast,
  type ChangedNoticeProps,
  type FreshSignInPanel,
} from "@/components/tp";
import { maskPromptPayId, parsePromptPayId } from "@/domain/promptpay-id";
import { format } from "@/strings/format";
import { acceptMoneyHolderAction, declineMoneyHolderRequestAction } from "../actions";
import { useStrings } from "@/strings/client";

type Props = {
  tripId: string;
  /** Who asked (the Trip creator) and who holds the money now, names only; null when nobody asked. */
  request: { requestedBy: string; currentHolder: string } | null;
  /** A fresh LINE sign-in that comes back to this screen (fresh-sign-in.ts, built on the server). */
  reauthHref: string;
  /**
   * SUC-62, from the server (`freshSignInRetryFor`): the phone fallback panel (shown straight away: the
   * last one-tap try came back unproven) or the desktop one (after a refused accept, like one tap).
   */
  notProven?: FreshSignInPanel;
};

/**
 * S16 prompt for the Member the Trip creator asked to become Money holder. They type their own
 * PromptPay ID (masked to the last 4 digits whenever the field isn't being edited, as on S03) and
 * accept; nothing changes until they do. The ID goes to the server only, never into a URL. Stays
 * mounted with no request so its toast outlives the refresh that removes the prompt.
 */
export function HolderRequest({ tripId, request, reauthHref, notProven }: Props) {
  const t = useStrings();
  const r = t.members.request;
  const money = t.createTrip.money;
  const [promptPayId, setPromptPayId] = useState("");
  const [editing, setEditing] = useState(false);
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

  const parsed = parsePromptPayId(promptPayId);
  const shown = editing || !parsed ? promptPayId : maskPromptPayId(parsed);

  const accept = () => {
    if (!parsed) {
      setFieldError(r.promptPayError);
      return;
    }
    setRunning("accept");
    startTransition(async () => {
      const result = await acceptMoneyHolderAction({ tripId, promptPayId });
      if (result.ok) {
        setPromptPayId("");
        setToast(r.accepted);
        return;
      }
      if (result.error === "invalid" && result.issues.some((issue) => issue.code === "reauth")) setNeedsLine(true);
      else if (result.error === "invalid" && result.issues.some((issue) => issue.code === "unavailable")) setFieldError(t.receivingAccount.unavailable);
      else if (result.error === "invalid") setFieldError(r.promptPayError);
      else setError(result.error === "forbidden" ? t.members.errors.forbidden : t.members.errors.failed);
    });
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
          <Field
            label={r.promptPay}
            value={shown}
            onChange={(e) => {
              setFieldError(undefined);
              setPromptPayId(e.target.value);
            }}
            onFocus={() => setEditing(true)}
            onBlur={() => setEditing(false)}
            inputMode="numeric"
            autoComplete="off"
            placeholder={money.promptPayPlaceholder}
            help={parsed?.kind === "national-id" ? money.promptPayNationalId : money.promptPayHelp}
            error={fieldError}
          />
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Button variant="secondary" icon={X} {...busyProps("decline")} onClick={decline}>
              {r.decline}
            </Button>
            <Button icon={Check} {...busyProps("accept")} onClick={accept}>
              {r.accept}
            </Button>
          </div>
        </Section>
      ) : null}
      <Toast message={toast} onDismiss={() => setToast("")} />
    </>
  );
}
