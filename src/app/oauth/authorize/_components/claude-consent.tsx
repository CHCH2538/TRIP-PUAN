"use client";

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  Ban,
  EyeOff,
  FileClock,
  HandCoins,
  History,
  Laptop,
  Luggage,
  Plug,
  ReceiptText,
  Scale,
  Send,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { CheckChoices } from "@/components/tp/choice";
import { Icon } from "@/components/tp/icon";
import { Section } from "@/components/tp/section";
import type { ActionResult } from "@/lib/action-result";
import type { WriteBox } from "@/server/oauth/scopes";
import { format } from "@/strings/format";
import { useText } from "@/strings/text";
import { claudeConnection as thClaudeConnection } from "@/strings/th/claude-connection";
import { limits as thLimits } from "@/strings/th/limits";

type FormAction = (state: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/** Why Allow didn't go through. `invalid`: the request no longer checks out (link changed or expired). */
export type ConsentErrorKind = "failed" | "tooMany" | "rateLimited" | "invalid";

export type ClaudeConsentProps = {
  /**
   * The checked client, a known app. `name` is our own name for it (KNOWN_CLIENTS), never the
   * `client_name` its metadata document gives; `host` is the client_id URL's host, always shown in full.
   */
  client: { name: string; host: string };
  /** The signed-in person's display name (the session's actor). */
  signedInAs: string;
  /** The redirect URI is http://127.0.0.1 or http://localhost (Claude Code): shows the "this computer" Banner. */
  loopback: boolean;
  /** The validated redirect URI's host, where the browser goes after Allow or Don't allow. */
  returnsToHost: string;
  /**
   * The write boxes whose scope the request asks for, in the consent page's order (SUC-89): each shows
   * as a tick box, unticked. A box that wasn't asked for isn't offered. Empty: no box, a read-only request.
   */
  asks: readonly WriteBox[];
  /**
   * The Server Actions with the request's parameters bound (`allowAction.bind(null, params)`). Allow's
   * form sends one field, `box`, once per box that is ticked (its value the box's name), and nothing
   * for an unticked one. Deny's form sends nothing. On
   * success both redirect; a returned error shows above the buttons (`too_many_connections` and
   * `rate_limited` issue codes have their own words, any other `invalid` reads as an expired link).
   */
  allowAction: FormAction;
  denyAction: FormAction;
  /** An error to show before any press. Previews only: dev leaves it out (errors come from the actions). */
  error?: ConsentErrorKind;
};

export function errorOf(state: ActionResult | null): ConsentErrorKind | null {
  if (!state || state.ok) return null;
  if (state.error !== "invalid") return "failed";
  const code = state.issues[0]?.code;
  if (code === "too_many_connections") return "tooMany";
  if (code === "rate_limited") return "rateLimited";
  return "invalid";
}

export function Point({ icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <li className="flex items-start gap-2.5">
      <Icon icon={icon} className="mt-0.5" />
      <span className="min-w-0 text-pretty">{children}</span>
    </li>
  );
}

/**
 * SUC-29, SUC-89 consent for a known app, under the page's TopBar: who asks (our name for it and its
 * host) and who is signed in, what the app can see and never sees, the write boxes that were asked for
 * (each off by default, its text naming everything the app can then do), what it can never do, the PDPA
 * line, where the browser goes back to, then Allow and Don't allow. Asked every
 * time, never skipped. Reads top to bottom on a phone; the buttons sit at the foot, in thumb reach.
 */
export function ClaudeConsent({ client, signedInAs, loopback, returnsToHost, asks, allowAction, denyAction, error }: ClaudeConsentProps) {
  const strings = { claudeConnection: useText("claudeConnection", thClaudeConnection), limits: useText("limits", thLimits) };
  const t = strings.claudeConnection.consent;
  const titleId = useId();
  const allowFormId = useId();
  // Nothing is ticked for the person, and a reload starts empty again.
  const [ticked, setTicked] = useState<string[]>([]);
  const [allowState, allow, allowing] = useActionState(allowAction, null);
  const [denyState, deny, denying] = useActionState(denyAction, null);
  const shownError = errorOf(allowState) ?? errorOf(denyState) ?? error ?? null;
  const errorText = shownError
    ? shownError === "rateLimited"
      ? strings.limits.tryLater
      : shownError === "invalid"
        ? t.invalid.body
        : t[shownError]
    : null;

  const read: [LucideIcon, string][] = [
    [Luggage, t.read.trips],
    [Users, t.read.members],
    [HandCoins, t.read.collections],
    [FileClock, t.read.slipsToReview],
    [Scale, t.read.balances],
    [Wallet, t.read.poolLog],
    [History, t.read.changeHistory],
    [ReceiptText, t.read.sideExpenses],
    [ArrowLeftRight, t.read.settlement],
  ];

  return (
    <section aria-labelledby={titleId} className="flex flex-1 flex-col">
      <div className="flex flex-col items-center gap-1 px-2 pt-6 text-center">
        {/* A round outline plate on a square sun, as FreshSignIn: a plug, never Claude's logo or ours. */}
        <span aria-hidden="true" className="relative block h-[92px] w-[104px]">
          <i className="absolute top-0 right-0 size-11 bg-sun" />
          <b className="absolute bottom-0 left-2 grid size-[76px] place-items-center rounded-full border-2 border-ink bg-surface">
            <Icon icon={Plug} size={34} strokeWidth={2.5} />
          </b>
        </span>
        <h2 id={titleId} className="m-0 mt-2.5 text-[22px] leading-[1.3] font-bold text-balance [overflow-wrap:anywhere]">
          {format(t.title, { name: client.name })}
        </h2>
        <p className="m-0 text-[17px] leading-[1.4] font-bold [overflow-wrap:anywhere]">{format(t.from, { host: client.host })}</p>
        <p className="m-0 text-small text-ink-muted [overflow-wrap:anywhere]">{format(t.signedInAs, { name: signedInAs })}</p>
      </div>

      {loopback ? <Banner variant="info" icon={Laptop} title={t.loopback} className="mt-space-5" /> : null}

      <Section as="h3" title={t.readTitle}>
        <ul className="m-0 mt-3 grid list-none grid-cols-2 gap-x-3 gap-y-2.5 p-0 text-body">
          {read.map(([icon, label]) => (
            <Point key={label} icon={icon}>
              {label}
            </Point>
          ))}
        </ul>
        <p className="m-0 mt-3 flex items-start gap-2.5 border-t border-line pt-3 text-body">
          <Icon icon={EyeOff} className="mt-0.5" />
          <span className="min-w-0 text-pretty">
            <b className="font-bold">{t.hiddenTitle}</b> {t.hidden}
          </span>
        </p>
      </Section>

      {asks.length > 0 ? (
        <Section as="h3" title={t.write.title} aside={<span className="shrink-0 text-body text-ink-muted">{t.write.optional}</span>}>
          <p className="m-0 mt-1 text-small text-ink-muted">{format(t.write.none, { name: client.name })}</p>
          <CheckChoices
            label={t.write.title}
            layout="list"
            className="mt-3"
            options={asks.map((box) => ({
              value: box,
              label: t.write.boxes[box].label,
              sub:
                box === "money" ? (
                  <>
                    {format(t.write.boxes.money.sub, { name: client.name })}
                    {/* Security's condition (ADR 0007 section 4): the three actions stand apart, in bold, so nobody ticks this thinking it only adds expenses. */}
                    <b className="mt-2 block font-bold">{format(t.write.moneyAlso, { name: client.name })}</b>
                    {Object.values(t.write.moneyAlsoList).map((line) => (
                      <span key={line} className="block">
                        • {line}
                      </span>
                    ))}
                  </>
                ) : (
                  format(t.write.boxes[box].sub, { name: client.name })
                ),
            }))}
            value={ticked}
            onValueChange={setTicked}
          />
          {/* The only fields Allow reads: one per ticked box. They belong to the Allow form below, wherever the boxes sit. */}
          {asks
            .filter((box) => ticked.includes(box))
            .map((box) => (
              <input key={box} type="hidden" name="box" value={box} form={allowFormId} />
            ))}
        </Section>
      ) : null}

      <Section as="h3" title={format(t.cannotTitle, { name: client.name })}>
        <ul className="m-0 mt-3 grid list-none gap-2.5 p-0 text-body">
          {[asks.length > 0 ? t.cannotEvenWithWrite : t.cannotReadOnly, ...Object.values(t.cannot)].map((label) => (
            <Point key={label} icon={Ban}>
              {label}
            </Point>
          ))}
        </ul>
      </Section>

      <Banner variant="info" icon={Send} title={format(t.privacy, { name: client.name })} className="mt-space-5" />

      <div className="mt-auto grid gap-3 pt-space-6">
        <p className="m-0 text-center text-small font-semibold [overflow-wrap:anywhere]">{format(t.returnsTo, { host: returnsToHost })}</p>
        {errorText ? <Banner live="alert" title={errorText} /> : null}
        <form id={allowFormId} action={allow} className="grid">
          <Button type="submit" block busy={allowing} busyLabel={t.allowing} disabled={denying}>
            {t.allow}
          </Button>
        </form>
        <form action={deny} className="grid">
          <Button type="submit" variant="secondary" block busy={denying} busyLabel={t.denying} disabled={allowing}>
            {t.deny}
          </Button>
        </form>
        <Link
          href="/account/claude"
          className="mx-auto inline-flex min-h-11 items-center text-center text-small font-semibold underline decoration-2 underline-offset-4"
        >
          {t.manage}
        </Link>
      </div>
    </section>
  );
}
