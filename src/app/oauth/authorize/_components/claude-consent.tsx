"use client";

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  Ban,
  EyeOff,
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
import { Banner, Button, CheckChoices, Icon, Section } from "@/components/tp";
import type { ActionResult } from "@/lib/action-result";
import { format } from "@/strings/format";
import { getStrings } from "@/strings/thai";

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
  /** The request's scope includes `trips:write`: shows the write tick box, unticked. */
  asksWrite: boolean;
  /**
   * The Server Actions with the request's parameters bound (`allowAction.bind(null, params)`). Allow's
   * form sends one field: `write=on`, only when the box is ticked. Deny's form sends nothing. On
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
 * SUC-29 consent for a known app, under the page's TopBar: who asks (our name for it and its host) and
 * who is signed in, what the app can see and never sees, the write box when write is asked for (off by
 * default), what it can never do, the PDPA line, where the browser goes back to, then Allow and Don't allow. Asked every
 * time, never skipped. Reads top to bottom on a phone; the buttons sit at the foot, in thumb reach.
 */
export function ClaudeConsent({ client, signedInAs, loopback, returnsToHost, asksWrite, allowAction, denyAction, error }: ClaudeConsentProps) {
  const t = getStrings().claudeConnection.consent;
  const titleId = useId();
  const allowFormId = useId();
  const [write, setWrite] = useState<string[]>([]);
  const [allowState, allow, allowing] = useActionState(allowAction, null);
  const [denyState, deny, denying] = useActionState(denyAction, null);
  const shownError = errorOf(allowState) ?? errorOf(denyState) ?? error ?? null;
  const errorText = shownError
    ? shownError === "rateLimited"
      ? getStrings().limits.tryLater
      : shownError === "invalid"
        ? t.invalid.body
        : t[shownError]
    : null;

  const read: [LucideIcon, string][] = [
    [Luggage, t.read.trips],
    [Users, t.read.members],
    [HandCoins, t.read.collections],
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

      {asksWrite ? (
        <div className="mt-space-5">
          <CheckChoices
            label={t.writeLabel}
            layout="list"
            options={[{ value: "write", label: t.writeLabel, sub: format(t.writeSub, { name: client.name }) }]}
            value={write}
            onValueChange={setWrite}
          />
          {/* The only field Allow reads. It belongs to the Allow form below, wherever the box sits. */}
          {write.includes("write") ? <input type="hidden" name="write" value="on" form={allowFormId} /> : null}
        </div>
      ) : null}

      <Section as="h3" title={format(t.cannotTitle, { name: client.name })}>
        <ul className="m-0 mt-3 grid list-none gap-2.5 p-0 text-body">
          {(asksWrite ? Object.values(t.cannot) : [t.cannotReadOnly, ...Object.values(t.cannot)]).map((label) => (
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
