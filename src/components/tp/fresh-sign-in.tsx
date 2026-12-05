import Link from "next/link";
import { useId } from "react";
import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Strings } from "@/strings";
import { getStrings } from "@/strings/thai";
import { Banner } from "./banner";
import { buttonVariants } from "./button-variants";
import { FreshSignInNoPassword } from "./fresh-sign-in-no-password";
import { Icon } from "./icon";
import { LineSignInLink } from "./line-sign-in-link";

/**
 * The risky step behind the gate: changing a Trip's receiving account or my own PromptPay (SUC-48),
 * accepting Money holder (SUC-62), or deleting my account (SUC-54).
 */
export type FreshSignInReason = "promptpay" | "myPromptPay" | "acceptHolder" | "deleteAccount";

/**
 * Which panel besides one tap (SUC-62), from dev's `freshSignInRetryFor` on the server, with the password
 * route back to this same screen. `fallback`: a phone whose one-tap try came back unproven. `desktop`: a
 * computer, always; LINE's screen leads with the QR code. Display only: the server's proof rule is the same.
 */
export type FreshSignInPanel = { panel: "fallback" | "desktop"; passwordUrl: string };

export type FreshSignInProps = {
  reason: FreshSignInReason;
  /**
   * Dev's one-tap `/auth/line/start` URL with `returnTo` already set to this same screen (path and query,
   * e.g. `/trips/abc/promptpay?from=settings`). This component never builds URLs.
   */
  startUrl: string;
  /** Where Cancel goes: the screen the person came from. */
  cancelHref: string;
  /**
   * Back from LINE without a sign-in. `cancelled`: they backed out (information, sun). `failed`: LINE or
   * the callback failed (an error, tomato). The button stays, so they can try again.
   */
  error?: "cancelled" | "failed";
  /**
   * The fallback or desktop panel (`FreshSignInPanel`); left out, the one-tap panel. The prop's name
   * predates SUC-62, when it only meant "the last try came back unproven".
   */
  notProven?: FreshSignInPanel;
  className?: string;
};

/** The panel's heading: the fallback names what happened; one tap and desktop ask to confirm. */
export const freshSignInTitle = (t: Strings["reauth"], notProven: FreshSignInPanel | undefined) =>
  notProven?.panel === "fallback" ? t.fallback.title : t.title;

/** The line under the heading: the fallback says what's next; the others say why, per step. */
export const freshSignInIntro = (t: Strings["reauth"], reason: FreshSignInReason, notProven: FreshSignInPanel | undefined) =>
  notProven?.panel === "fallback" ? t.fallback.body : t.reason[reason];

/**
 * The panel's lines and LINE button, by panel (designer copy, SUC-62 comment 12208): one tap (how, then the
 * button), the phone fallback (what LINE asks, where to set it, the password route, "no LINE password"), or
 * the desktop one (QR first, the button, or a password, the safety line). Also used by the Money holder
 * prompt (S16), which has its own heading.
 */
export function FreshSignInRoute({ t, startUrl, notProven }: { t: Strings["reauth"]; startUrl: string; notProven?: FreshSignInPanel }) {
  const howId = useId();
  if (notProven?.panel === "fallback") {
    return (
      <>
        <div className="grid gap-1">
          <p className="m-0">{t.fallback.asks}</p>
          <p className="m-0 text-small text-ink-muted">{t.fallback.where}</p>
        </div>
        <LineSignInLink href={notProven.passwordUrl} label={t.fallback.button} busyLabel={t.busy} />
        <FreshSignInNoPassword passwordUrl={notProven.passwordUrl} t={t} />
      </>
    );
  }
  if (notProven?.panel === "desktop") {
    return (
      <>
        <div className="grid gap-1">
          <p className="m-0">{t.desktop.qr}</p>
          <p className="m-0 text-small text-ink-muted">{t.desktop.qrHow}</p>
        </div>
        <LineSignInLink href={notProven.passwordUrl} label={t.desktop.button} busyLabel={t.busy} />
        <div className="grid gap-1 text-center">
          <p className="m-0 text-small text-ink-muted">{t.desktop.orPassword}</p>
          <p className="m-0 text-small text-ink-muted">{t.safety}</p>
        </div>
      </>
    );
  }
  return (
    <>
      <p id={howId} className="m-0 text-center text-small text-ink-muted">
        {t.how}
      </p>
      <LineSignInLink href={startUrl} label={t.button} busyLabel={t.busy} describedBy={howId} />
    </>
  );
}

/**
 * Shown in place of the form when the last LINE sign-in is older than 10 minutes (SUC-48 PM decision):
 * why it is asked, the panel's LINE button (SUC-62: one tap, the phone fallback, or the desktop one), and
 * Cancel.
 *
 * Dev's contract: render `FreshSignIn` when the step needs a fresh sign-in and the session's sign-in is
 * older than 10 minutes, else the form (with `FreshSignInDone` on top right after returning). The server
 * checks the 10 minutes again on submit: this screen is a courtesy, not the guard.
 */
export function FreshSignIn({ reason, startUrl, cancelHref, error, notProven, className }: FreshSignInProps) {
  const t = getStrings().reauth;
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={cn("flex flex-1 flex-col pb-6", className)}>
      {error === "cancelled" ? (
        <Banner variant="info" live="status" title={t.cancelled.title} body={t.cancelled.body} className="mt-3" />
      ) : null}
      {error === "failed" ? <Banner live="alert" title={t.failed.title} body={t.failed.body} className="mt-3" /> : null}

      <div className="flex flex-col items-center gap-1.5 px-2 pt-9 text-center">
        {/* A round outline plate on a square sun: the shape mix of ResultState, turned around. */}
        <span aria-hidden="true" className="relative block h-[92px] w-[104px]">
          <i className="absolute top-0 right-0 size-11 bg-sun" />
          <b className="absolute bottom-0 left-2 grid size-[76px] place-items-center rounded-full border-2 border-ink bg-surface">
            <Icon icon={ShieldCheck} size={34} strokeWidth={2.5} />
          </b>
        </span>
        <h2 id={titleId} className="m-0 mt-2.5 text-[22px] leading-[1.3] font-bold text-balance">
          {freshSignInTitle(t, notProven)}
        </h2>
        <p className="m-0 max-w-[32ch] text-body text-pretty">{freshSignInIntro(t, reason, notProven)}</p>
      </div>

      <div className="mt-auto grid gap-3 pt-space-6">
        <FreshSignInRoute t={t} startUrl={startUrl} notProven={notProven} />
        <Link href={cancelHref} className={buttonVariants({ variant: "secondary", block: true })}>
          {t.cancel}
        </Link>
      </div>
    </section>
  );
}

export type FreshSignInDoneProps = {
  /** Accepting Money holder has no form to come back to (S16 accepts straight away), so no banner. */
  reason: Exclude<FreshSignInReason, "acceptHolder">;
  className?: string;
};

/**
 * Back from LINE, signed in: a short banner at the top of the form saying the step is open for 10
 * minutes. Show it once, on the return (dev decides, e.g. from a `reauth=done` flag it sets).
 */
export function FreshSignInDone({ reason, className }: FreshSignInDoneProps) {
  const t = getStrings().reauth;
  return <Banner variant="info" live="status" icon={ShieldCheck} title={t.done[reason]} className={cn("mt-3", className)} />;
}
