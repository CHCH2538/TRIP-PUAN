"use client";

import { useState, useTransition } from "react";
import { Copy, KeyRound, Unlink } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Field } from "@/components/tp/field";
import { Pill } from "@/components/tp/pill";
import { Section } from "@/components/tp/section";
import { Toast } from "@/components/tp/toast";
import type { ActionResult } from "@/lib/action-result";
import { format } from "@/strings/format";
import { createGroupLinkCodeAction, unlinkGroupAction } from "../actions";
import { useText } from "@/strings/text";
import { lineGroup as thLineGroup } from "@/strings/th/line-group";

type Props = {
  tripId: string;
  isLinked: boolean;
  /** The live one-time code and its expiry time (Bangkok, HH:MM), or null when there is none. */
  code: { code: string; expiresAt: string } | null;
  /** A Closed Trip (SUC-28): no code to get, only the unlink. */
  closed: boolean;
};

/** ผูกกลุ่ม LINE for the Trip creator: get a code to type in the group, or unlink the group. */
export function LineGroupPanel({ tripId, isLinked, code, closed }: Props) {
  const t = useText("lineGroup", thLineGroup);
  const [toast, setToast] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const command = code ? format(t.command, { code: code.code }) : "";

  const run = (action: () => Promise<ActionResult>, done?: string) => {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setError(null);
        if (done) setToast(done);
        return;
      }
      setError(result.error === "forbidden" ? t.errors.forbidden : t.errors.failed);
    });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setToast(t.copied);
    } catch {
      // Clipboard blocked: the field is read-only text, select it by hand.
    }
  };

  return (
    <>
      {error ? <Banner live="alert" title={error} className="mt-4" /> : null}
      <div className="mt-4 flex items-center justify-between gap-3">
        <span>{t.row}</span>
        <Pill variant={isLinked ? "paid" : "unpaid"}>{isLinked ? t.linked : t.notLinked}</Pill>
      </div>
      <p className="m-0 mt-3">{closed ? (isLinked ? t.closedLinkedBody : t.closedBody) : isLinked ? t.linkedBody : t.lead}</p>
      <p className="m-0 mt-2 text-small text-ink-muted">{t.groupSees}</p>

      {closed ? null : (
        <>
          <Section title={`1. ${t.step1}`} as="h2">
            <p className="m-0 mt-1 text-small text-ink-muted">{t.step1Body}</p>
          </Section>

          <Section title={`2. ${t.step2}`} as="h2">
            <p className="m-0 mt-1 text-small text-ink-muted">{t.step2Body}</p>
            {code ? (
              <>
                <Field
                  label={t.message}
                  value={command}
                  readOnly
                  help={format(t.expires, { time: code.expiresAt })}
                  onFocus={(event) => event.target.select()}
                  className="mt-3"
                />
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <Button variant="secondary" icon={Copy} onClick={copy}>
                    {t.copy}
                  </Button>
                  <Button variant="ghost" icon={KeyRound} busy={pending} onClick={() => run(() => createGroupLinkCodeAction({ tripId }))}>
                    {t.newCode}
                  </Button>
                </div>
              </>
            ) : (
              <Button block icon={KeyRound} busy={pending} className="mt-3" onClick={() => run(() => createGroupLinkCodeAction({ tripId }))}>
                {t.getCode}
              </Button>
            )}
          </Section>
        </>
      )}

      {isLinked ? (
        <div className="mt-auto pt-6">
          <Button variant="ghost" size="sm" icon={Unlink} busy={pending} className="-ml-1.5" onClick={() => run(() => unlinkGroupAction({ tripId }), t.unlinked)}>
            {t.unlink}
          </Button>
        </div>
      ) : null}
      <Toast message={toast} onDismiss={() => setToast("")} />
    </>
  );
}
