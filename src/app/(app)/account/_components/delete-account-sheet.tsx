"use client";

import { useActionState, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ImageOff, LogOut, Trash2, UserRoundMinus, Wallet, type LucideIcon } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice } from "@/components/tp/changed-notice";
import { Field } from "@/components/tp/field";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { useReturnFocus } from "../../trips/[tripId]/collections/_components/return-focus";
import type { FormAction } from "../../trips/[tripId]/collections/_components/types";
import { matchesDeletePhrase } from "./delete-phrase";
import { useText } from "@/strings/text";
import { account as thAccount } from "@/strings/th/account";

/** A Trip that isn't Closed and still needs this person. */
export type DeleteBlocker = {
  tripId: string;
  tripName: string;
  role: "creator" | "holder" | "both";
  /** What to do first, chosen by the server (account.blocked.todo): there is always a way. */
  todo: "close" | "closeLater" | "unarchive" | "handOver" | "askCreator";
  /** The Trip, where they close it (the Trip home or its settings). */
  href: string;
};

export type DeleteAccountSheetProps = {
  /**
   * Every Trip that isn't Closed where this person is the Trip creator or the Money holder. Non-empty:
   * the sheet says what to do per Trip and holds no form at all.
   */
  blockers: DeleteBlocker[];
  /**
   * The Server Action. The form sends `confirm`, the typed text, which the action checks again with
   * `matchesDeletePhrase`, together with a fresh sign-in and the blockers. `invalid` with path "confirm"
   * when it does not match; `forbidden` when a blocking Trip turned up since the sheet opened (or the
   * sign-in went stale). On success it signs the person out and shows `AccountDeleted`.
   */
  action: FormAction;
  /** Where closing or cancelling goes (/account). */
  closeHref: string;
  /**
   * The fresh LINE sign-in gate, when the last sign-in is too old to delete with (SUC-48 `FreshSignIn`,
   * placed by dev). Given: the sheet shows it instead of the confirm, with Cancel only.
   */
  freshSignInSlot?: ReactNode;
  /** The link that opened the sheet (accountOpenerIds.delete). */
  openerId?: string;
  /** What the field starts with. Previews only: dev leaves it out. */
  defaultTyped?: string;
};

/** The sheet's one way out, full width, when there is nothing to confirm. */
function CloseLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} replace scroll={false} className={buttonVariants({ variant: "secondary", block: true })}>
      {children}
    </Link>
  );
}

function Point({ icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <li className="flex items-start gap-2.5">
      <Icon icon={icon} size={18} className="mt-1 shrink-0" />
      <span className="text-pretty">{children}</span>
    </li>
  );
}

/**
 * Delete my account (SUC-54). Three states, in order: a Trip still needs them (what to do first, no
 * form); the sign-in is too old (the fresh sign-in, nothing else); the confirm (what happens, the phrase
 * typed before the danger button wakes up). Calm, like deleting a Trip: it's their right.
 */
export function DeleteAccountSheet({ blockers, action, closeHref, freshSignInSlot, openerId, defaultTyped = "" }: DeleteAccountSheetProps) {
  const t = useText("account", thAccount);
  const c = t.confirm;
  const router = useRouter();
  useReturnFocus(openerId);
  const [state, formAction, isPending] = useActionState(action, null);
  const [typed, setTyped] = useState(defaultTyped);
  const formId = useId();

  const blocked = blockers.length > 0;
  const lateBlock = state?.ok === false && state.error === "forbidden";
  const mismatch = state?.ok === false && state.error === "invalid" && state.issues.some((i) => i.path === "confirm");
  const failed = state?.ok === false && !lateBlock && !mismatch;
  const matches = matchesDeletePhrase(typed);

  let title: string = c.title;
  let body: ReactNode;
  let footer: ReactNode;

  if (blocked) {
    title = t.blocked.title;
    body = (
      <>
        <p className="m-0 mt-2 text-body text-pretty">{t.blocked.lead}</p>
        <List className="mt-2">
          {blockers.map((b) => (
            <ListRow key={b.tripId} href={b.href} title={b.tripName} sub={`${t.blocked.role[b.role]} · ${t.blocked.todo[b.todo]}`} chevron />
          ))}
        </List>
      </>
    );
    footer = <CloseLink href={closeHref}>{t.blocked.ok}</CloseLink>;
  } else if (freshSignInSlot) {
    body = <div className="mt-2">{freshSignInSlot}</div>;
    footer = <CloseLink href={closeHref}>{c.cancel}</CloseLink>;
  } else {
    body = (
      <form
        id={formId}
        action={formAction}
        // Enter in the only field submits the form on its own: not before the phrase matches.
        onSubmit={(e) => {
          if (!matches) e.preventDefault();
        }}
      >
        {/* SUC-76: the button loads the latest in place, so the sheet shows the Trips that need them. */}
        {lateBlock ? <ChangedNotice title={t.blocked.title} body={c.blockedLate} action={c.blockedLateAction} /> : null}
        {failed ? <Banner live="alert" title={c.failed} className="mt-2" /> : null}
        <p className="m-0 mt-2 text-body font-semibold">{c.lead}</p>
        <ul className="m-0 mt-2.5 grid list-none gap-2.5 p-0 text-body">
          <Point icon={Wallet}>{c.money}</Point>
          <Point icon={UserRoundMinus}>{format(c.left, { name: t.formerMember })}</Point>
          <Point icon={ImageOff}>{c.removed}</Point>
          <Point icon={LogOut}>{c.signOut}</Point>
        </ul>
        <p className="m-0 mt-3 text-small text-pretty text-ink-muted">{c.keepFirst}</p>
        {lateBlock ? null : (
          <Field
            name="confirm"
            label={format(c.field, { phrase: c.phrase })}
            help={matches ? undefined : c.fieldHelp}
            error={mismatch && !matches ? c.mismatch : undefined}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="done"
            className="mt-space-5"
          />
        )}
      </form>
    );
    footer = lateBlock ? (
      <CloseLink href={closeHref}>{c.cancel}</CloseLink>
    ) : (
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <Link href={closeHref} replace scroll={false} className={cn(buttonVariants({ variant: "secondary" }), "px-4")}>
          {c.cancel}
        </Link>
        <Button
          type="submit"
          form={formId}
          variant="danger"
          icon={Trash2}
          disabled={!matches}
          busy={isPending}
          busyLabel={c.pending}
          className="px-4"
        >
          {c.submit}
        </Button>
      </div>
    );
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
      title={title}
      footer={footer}
    >
      {body}
    </Sheet>
  );
}
