"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { Check, Copy, Link as LinkIcon, Lock, X } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { buttonVariants } from "@/components/tp/button-variants";
import { ChangedNotice, type ChangedNoticeProps } from "@/components/tp/changed-notice";
import { Field } from "@/components/tp/field";
import { ResultState } from "@/components/tp/result-state";
import { Toast } from "@/components/tp/toast";
import type { ShareMessage } from "@/domain/share-cards";
import type { ActionResult } from "@/lib/action-result";
import { format } from "@/strings/format";
import { ShareToGroupButton } from "../../_components/share-to-group-button";
import { createInviteLinkAction, turnOffInviteLinkAction } from "../actions";
import { useText } from "@/strings/text";
import { members as thMembers } from "@/strings/th/members";

type Props = {
  tripId: string;
  /**
   * The link to share while it is on; null while it is off or was never made. `messages` is the C1
   * card for LINE's share picker; `shareHref` is LINE's share URL, used where the picker can't open.
   */
  link: { url: string; shareHref: string; messages: ShareMessage[] } | null;
  /** off: it was turned off. none: no link was ever made. */
  state: "on" | "off" | "none";
  /** S04 "just created": the first view after S03 saved the Trip, with its first link. */
  created?: { tripName: string; tripHref: string };
};

/** S04 for the Trip creator: copy or share the link, turn it off (after a confirm), make a new one. */
export function InvitePanel({ tripId, link, state, created }: Props) {
  const t = useText("members", thMembers);
  const confirmId = useId();
  /** One toast for the whole screen: copy, a new link, and the share result (A-30). */
  const [toast, setToast] = useState<{ message: string; isSent?: boolean } | null>(null);
  const [error, setError] = useState<string | ChangedNoticeProps | null>(null);
  const [pending, startTransition] = useTransition();
  const [confirmingOff, setConfirmingOff] = useState(false);
  const [renewed, setRenewed] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const linkRef = useRef<HTMLInputElement>(null);
  const turnOffRef = useRef<HTMLButtonElement>(null);
  const keepOnRef = useRef<HTMLButtonElement>(null);
  const makeLinkRef = useRef<HTMLButtonElement>(null);
  const shownState = useRef(state);

  // Turning the link off or making a new one swaps the pressed button out: put focus on what
  // replaced it (the new link, or the button that makes one) instead of letting it fall to the page.
  useEffect(() => {
    if (shownState.current === state) return;
    shownState.current = state;
    if (state === "on") linkRef.current?.focus();
    else makeLinkRef.current?.focus();
  }, [state]);

  const run = (action: () => Promise<ActionResult>, done?: () => void) => {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setError(null);
        setConfirmingOff(false);
        setCopyFailed(false);
        done?.();
        return;
      }
      setError(result.error === "forbidden" ? t.errors.forbidden : t.errors.failed);
    });
  };

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopyFailed(false);
      setToast({ message: t.invite.copied });
    } catch {
      // Clipboard blocked (common in in-app browsers): show the link, select it, and say how to copy it.
      flushSync(() => setCopyFailed(true));
      linkRef.current?.focus();
      linkRef.current?.select();
    }
  };

  const askTurnOff = () => {
    flushSync(() => setConfirmingOff(true));
    keepOnRef.current?.focus();
  };
  const keepOn = () => {
    flushSync(() => setConfirmingOff(false));
    turnOffRef.current?.focus();
  };

  const linkField = (help: string) =>
    link ? (
      <Field
        ref={linkRef}
        label={t.invite.link}
        value={link.url}
        readOnly
        leadIcon={LinkIcon}
        help={help}
        onFocus={(event) => event.target.select()}
      />
    ) : null;

  return (
    <>
      {typeof error === "string" ? (
          <Banner live="alert" title={error} className="mt-4" />
        ) : error ? (
          <ChangedNotice {...error} className="mt-4" />
        ) : null}
      {created && state === "on" && link ? (
        <>
          <ResultState
            as="h1"
            icon={Check}
            glyph="solid"
            title={t.invite.createdTitle}
            body={format(t.invite.createdBody, { name: created.tripName })}
            className="pt-[22px]"
          />
          {copyFailed ? linkField(t.invite.copyFailed) : null}
          <div className="mt-auto grid gap-3 pt-6">
            <ShareToGroupButton messages={link.messages} fallbackUrl={link.shareHref} label={t.invite.share} onResult={setToast} />
            <Button variant="secondary" icon={Copy} onClick={copy}>
              {t.invite.copy}
            </Button>
            <a href={created.tripHref} className={buttonVariants({ variant: "ghost" })}>
              {t.invite.goToTrip}
            </a>
          </div>
        </>
      ) : state === "on" && link ? (
        <>
          {linkField(copyFailed ? t.invite.copyFailed : renewed ? t.invite.renewedHelp : t.invite.help)}
          <p className="m-0 mt-1.5 text-small text-ink-muted">{t.invite.seesMembers}</p>
          {confirmingOff ? (
            <div
              role="group"
              aria-labelledby={`${confirmId}-title`}
              aria-describedby={`${confirmId}-body`}
              className="mt-3 border-2 border-ink bg-surface-raised p-3.5"
            >
              <p id={`${confirmId}-title`} className="m-0 font-bold">
                {t.invite.confirmOffTitle}
              </p>
              <p id={`${confirmId}-body`} className="m-0 mt-1 text-small">
                {t.invite.confirmOffBody}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Button ref={keepOnRef} variant="secondary" size="sm" onClick={keepOn}>
                  {t.invite.keepOn}
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  icon={Lock}
                  busy={pending}
                  onClick={() => run(() => turnOffInviteLinkAction({ tripId }), () => setRenewed(false))}
                >
                  {t.invite.confirmOff}
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-1.5">
              <Button ref={turnOffRef} variant="ghost" size="sm" icon={Lock} className="-ml-1.5" onClick={askTurnOff}>
                {t.invite.turnOff}
              </Button>
            </div>
          )}
          {/* One under the other, as after Create trip above: side by side, "Share in group" took two lines. */}
          <div className="mt-auto grid gap-3 pt-6">
            <ShareToGroupButton messages={link.messages} fallbackUrl={link.shareHref} label={t.invite.share} onResult={setToast} />
            <Button variant="secondary" icon={Copy} onClick={copy}>
              {t.invite.copy}
            </Button>
          </div>
        </>
      ) : (
        <>
          {state === "off" ? (
            <Banner variant="info" icon={Lock} title={t.invite.offTitle} body={t.invite.offBody} className="mt-4" />
          ) : (
            <p className="m-0 mt-4">{t.invite.noneBody}</p>
          )}
          <div className="mt-auto pt-6">
            <Button
              ref={makeLinkRef}
              block
              icon={LinkIcon}
              busy={pending}
              onClick={() => {
                const wasOff = state === "off";
                run(
                  () => createInviteLinkAction({ tripId }),
                  () => {
                    setRenewed(wasOff);
                    if (wasOff) setToast({ message: t.invite.renewed });
                  },
                );
              }}
            >
              {state === "off" ? t.invite.renew : t.invite.create}
            </Button>
          </div>
        </>
      )}
      <Toast message={toast?.message} icon={toast?.isSent === false ? X : Check} onDismiss={() => setToast(null)} />
    </>
  );
}
