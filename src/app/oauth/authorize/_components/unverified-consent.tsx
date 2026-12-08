"use client";

import { useActionState, useEffect, useId, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Ban, EyeOff, HandCoins, Luggage, ReceiptText, Scale, Send, ShieldAlert, TriangleAlert, Users, Wallet, type LucideIcon } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { CheckChoices } from "@/components/tp/choice";
import { FreshSignInRoute, type FreshSignInPanel } from "@/components/tp/fresh-sign-in";
import { Icon } from "@/components/tp/icon";
import { Section } from "@/components/tp/section";
import type { ActionResult } from "@/lib/action-result";
import { format } from "@/strings/format";
import { errorOf, Point } from "./claude-consent";
import { claudeConnection as thClaudeConnection } from "@/strings/th/claude-connection";
import { limits as thLimits } from "@/strings/th/limits";
import { reauth as thReauth } from "@/strings/th/reauth";

type FormAction = (state: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/**
 * Who asks, for every screen of an unverified app (SUC-90). `host` is the client_id URL's host as the
 * server parsed it: ASCII, in full, never shortened. It is the app's name here.
 */
type Asker = {
  host: string;
  /** The validated redirect URI's host, where the browser goes after either answer. For an unverified app it is `host`. */
  returnsToHost: string;
};

/** The round outline plate on a tomato square: a shield with a mark, never the app's own logo. */
function Plate() {
  return (
    <span aria-hidden="true" className="relative block h-[92px] w-[104px]">
      <i className="absolute top-0 right-0 size-11 bg-tomato" />
      <b className="absolute bottom-0 left-2 grid size-[76px] place-items-center rounded-full border-2 border-ink bg-surface">
        <Icon icon={ShieldAlert} size={34} strokeWidth={2.5} />
      </b>
    </span>
  );
}

/** A string with `{host}` in it, the host in bold and never broken off from its own line unless it must wrap. */
function WithHost({ text, host }: { text: string; host: string }) {
  const [before, after = ""] = text.split("{host}");
  return (
    <>
      {before}
      <b className="font-bold [overflow-wrap:anywhere]">{host}</b>
      {after}
    </>
  );
}

type SummaryProps = Asker & {
  /** The client_id URL's path as the server parsed it (ASCII). Shown as text under the host, never as a link. */
  path: string;
  /** What the app calls itself, already cleaned and cut on the server (one line, 40 characters). Null: none. */
  claimedName: string | null;
  signedInAs: string;
  /** The request asked for `trips:write`: says it was cut down to read. */
  askedWrite: boolean;
  titleId: string;
};

/**
 * The part every unverified-app page shares, top to bottom (designer, SUC-90 comment 12304): the
 * warning, who asks (the host as the name; the client ID's path and what it calls itself small under it,
 * never alone), what it
 * can read, what it never gets, that it can't change anything, where the data goes and for how long.
 */
function Summary({ host, path, claimedName, signedInAs, askedWrite, titleId }: SummaryProps) {
  const consent = thClaudeConnection.consent;
  const t = consent.unverified;
  const read: [LucideIcon, string][] = [
    [Luggage, consent.read.trips],
    [Users, consent.read.members],
    [HandCoins, consent.read.collections],
    [Scale, consent.read.balances],
    [Wallet, consent.read.poolLog],
    [ReceiptText, consent.read.sideExpenses],
    [ArrowLeftRight, consent.read.settlement],
  ];
  return (
    <>
      <Banner icon={ShieldAlert} title={t.bannerTitle} body={t.bannerBody} className="mt-3" />

      <div className="flex flex-col items-center gap-1 px-2 pt-6 text-center">
        <Plate />
        <p className="m-0 mt-2.5 text-small text-ink-muted">{t.asks}</p>
        {/* The host is the name: large, in full, wrapping anywhere rather than cut. */}
        <h2 id={titleId} className="m-0 max-w-full text-[26px] leading-[1.25] font-bold [overflow-wrap:anywhere]">
          {host}
        </h2>
        {/* The path tells two apps on one shared host apart (ADR 0007 section 4): plain text, in full, never a link. */}
        <p dir="ltr" className="m-0 max-w-full text-small text-ink-muted [overflow-wrap:anywhere]">
          {path}
        </p>
        {claimedName ? (
          <p className="m-0 flex max-w-full justify-center text-small text-ink-muted">
            <span className="min-w-0 truncate">{format(t.callsItself, { name: claimedName })}</span>
            <span className="shrink-0 whitespace-pre"> · {t.ownName}</span>
          </p>
        ) : null}
        <p className="m-0 mt-1 text-small text-ink-muted [overflow-wrap:anywhere]">{format(consent.signedInAs, { name: signedInAs })}</p>
      </div>

      <Section as="h3" title={t.readTitle}>
        <ul className="m-0 mt-3 grid list-none grid-cols-2 gap-x-3 gap-y-2.5 p-0 text-body">
          {read.map(([icon, label]) => (
            <Point key={label} icon={icon}>
              {label}
            </Point>
          ))}
        </ul>
        <p className="m-0 mt-2.5 text-small text-ink-muted">{t.readIncludes}</p>
        <ul className="m-0 mt-3 grid list-none gap-2.5 border-t border-line p-0 pt-3 text-body">
          {(
            [
              [EyeOff, t.neverTitle, t.never],
              [Ban, t.cannotTitle, t.cannot],
            ] as const
          ).map(([icon, title, text]) => (
            <li key={title} className="flex items-start gap-2.5">
              <Icon icon={icon} className="mt-0.5" />
              <span className="min-w-0 text-pretty">
                <b className="font-bold">{title}</b> {text}
              </span>
            </li>
          ))}
        </ul>
        {askedWrite ? <p className="m-0 mt-3 border-l-4 border-ink pl-3 text-body text-pretty">{t.askedWrite}</p> : null}
      </Section>

      <Banner variant="info" icon={Send} title={<WithHost text={t.privacy} host={host} />} className="mt-space-5" />
      <p className="m-0 mt-2.5 text-small text-ink-muted text-pretty">{t.lifetime}</p>
    </>
  );
}

function GoesTo({ host }: { host: string }) {
  const t = thClaudeConnection.consent.unverified;
  return (
    <p className="m-0 text-center text-small font-semibold">
      <WithHost text={t.goesTo} host={host} />
    </p>
  );
}

export type UnverifiedConsentProps = Omit<SummaryProps, "titleId"> & {
  /**
   * The Server Actions with the request's parameters bound. Allow's form sends one field, `trust=on`,
   * only while the box is ticked; the server refuses an Allow without it. Deny's form sends nothing.
   */
  allowAction: FormAction;
  denyAction: FormAction;
};

/**
 * SUC-90 consent for an unverified app, under the page's TopBar. No write boxes. "Don't allow" is the
 * primary button; "Allow viewing" is the outline one and stays disabled until the person ticks "I know
 * and trust {host}". The tick is never set for them: it starts empty on every load, and again when the
 * page comes back from the browser's back/forward cache.
 */
export function UnverifiedConsent({ allowAction, denyAction, ...asker }: UnverifiedConsentProps) {
  const consent = thClaudeConnection.consent;
  const t = consent.unverified;
  const titleId = useId();
  const hintId = useId();
  const [ticked, setTicked] = useState<string[]>([]);
  const trusted = ticked.includes("trust");
  const [allowState, allow, allowing] = useActionState(allowAction, null);
  const [denyState, deny, denying] = useActionState(denyAction, null);

  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setTicked([]);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  const issue = allowState && !allowState.ok && allowState.error === "invalid" ? allowState.issues[0]?.code : undefined;
  const shownError = errorOf(allowState) ?? errorOf(denyState);
  const error: { title: string; body?: string } | null =
    issue === "too_many_unverified"
      ? { title: t.limitTitle, body: t.limitBody }
      : issue === "required"
        ? { title: t.tickFirst }
        : shownError === "rateLimited"
          ? { title: thLimits.tryLater }
          : shownError === "invalid"
            ? { title: consent.invalid.body }
            : shownError
              ? { title: consent[shownError] }
              : null;

  return (
    <section aria-labelledby={titleId} className="flex flex-1 flex-col">
      <Summary {...asker} titleId={titleId} />

      <div className="mt-space-5">
        <CheckChoices
          label={format(t.trust, { host: asker.host })}
          layout="list"
          options={[{ value: "trust", label: <WithHost text={t.trust} host={asker.host} /> }]}
          value={ticked}
          onValueChange={setTicked}
        />
      </div>

      <div className="mt-auto grid gap-3 pt-space-5">
        <GoesTo host={asker.returnsToHost} />
        {error ? <Banner live="alert" title={error.title} body={error.body} /> : null}
        <form action={deny} className="grid">
          <Button type="submit" block busy={denying} busyLabel={consent.denying} disabled={allowing}>
            {consent.deny}
          </Button>
        </form>
        <form action={allow} className="grid">
          {/* The only field Allow reads from the form. Absent until the box is ticked. */}
          {trusted ? <input type="hidden" name="trust" value="on" /> : null}
          <Button
            type="submit"
            variant="secondary"
            block
            busy={allowing}
            busyLabel={consent.allowing}
            disabled={!trusted || denying}
            aria-describedby={trusted ? undefined : hintId}
          >
            {t.allow}
          </Button>
        </form>
        {trusted ? null : (
          <p id={hintId} className="m-0 text-center text-small text-ink-muted">
            {t.tickFirst}
          </p>
        )}
      </div>
    </section>
  );
}

export type UnverifiedLimitProps = Omit<SummaryProps, "titleId"> & { denyAction: FormAction };

/**
 * The same page when the person already has 3 unverified apps connected (security condition 5): no
 * tick box and no Allow at all. "Don't allow" goes back to the app; the link opens the AI apps page,
 * where they can disconnect one and then start again from the app.
 */
export function UnverifiedLimit({ denyAction, ...asker }: UnverifiedLimitProps) {
  const consent = thClaudeConnection.consent;
  const t = consent.unverified;
  const titleId = useId();
  const [denyState, deny, denying] = useActionState(denyAction, null);
  return (
    <section aria-labelledby={titleId} className="flex flex-1 flex-col">
      <Summary {...asker} titleId={titleId} />
      <div className="mt-auto grid gap-3 pt-space-6">
        <Banner icon={TriangleAlert} title={t.limitTitle} body={t.limitBody} />
        <GoesTo host={asker.returnsToHost} />
        {errorOf(denyState) ? <Banner live="alert" title={consent.invalid.body} /> : null}
        <form action={deny} className="grid">
          <Button type="submit" block busy={denying} busyLabel={consent.denying}>
            {consent.deny}
          </Button>
        </form>
        <Link href="/account/claude" className="mx-auto inline-flex min-h-11 items-center text-center text-body font-bold underline decoration-2 underline-offset-4">
          {t.openApps}
        </Link>
      </div>
    </section>
  );
}

export type UnverifiedFreshSignInProps = Asker & {
  /**
   * The one-tap `/auth/line/start` URL. Its `returnTo` names the request the server stored
   * (`/oauth/authorize?request=<id>`), never the request's own parameters.
   */
  startUrl: string;
  /** The fallback or desktop panel, from `freshSignInRetryFor`; left out, the one-tap panel. */
  notProven?: FreshSignInPanel;
  denyAction: FormAction;
};

/**
 * Before an unverified app's consent page: the LINE sign-in is older than 10 minutes (ADR 0007 section
 * 4, ADR 0006's screen). Why, by the app's host; the same LINE panel as every other fresh sign-in; and
 * "Don't allow", which goes back to the app. A courtesy, not the guard: Allow checks the 10 minutes again.
 */
export function UnverifiedFreshSignIn({ host, returnsToHost, startUrl, notProven, denyAction }: UnverifiedFreshSignInProps) {
  const strings = { claudeConnection: thClaudeConnection, reauth: thReauth };
  const t = strings.claudeConnection.consent.unverified;
  const titleId = useId();
  const [denyState, deny, denying] = useActionState(denyAction, null);
  return (
    <section aria-labelledby={titleId} className="flex flex-1 flex-col pb-6">
      <div className="flex flex-col items-center gap-1.5 px-2 pt-9 text-center">
        <Plate />
        <h2 id={titleId} className="m-0 mt-2.5 text-[22px] leading-[1.3] font-bold text-balance">
          {strings.reauth.title}
        </h2>
        {/* Always names the host, whichever LINE panel follows. */}
        <p className="m-0 max-w-[32ch] text-body text-pretty">
          <WithHost text={t.freshBody} host={host} />
        </p>
      </div>
      <div className="mt-auto grid gap-3 pt-space-6">
        {errorOf(denyState) ? <Banner live="alert" title={strings.claudeConnection.consent.invalid.body} /> : null}
        <FreshSignInRoute t={strings.reauth} startUrl={startUrl} notProven={notProven} />
        <form action={deny} className="grid">
          <Button type="submit" variant="secondary" block busy={denying} busyLabel={strings.claudeConnection.consent.denying} className="py-2.5 leading-[1.3]">
            <span className="[overflow-wrap:anywhere]">{format(t.freshDeny, { host: returnsToHost })}</span>
          </Button>
        </form>
      </div>
    </section>
  );
}
