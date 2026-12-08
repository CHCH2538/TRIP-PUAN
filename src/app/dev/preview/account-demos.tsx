"use client";

// SUC-54 the account page: download my data, delete my account, for the design system preview (dev only).
// The fresh sign-in gate is SUC-48's FreshSignIn on another branch: a stand-in box takes its place here.
import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LanguageSwitch } from "@/components/tp/language-switch";
import { buttonVariants } from "@/components/tp/button-variants";
import type { FormAction } from "@/app/(app)/trips/[tripId]/collections/_components/types";
import { AccountDeleted } from "@/app/(app)/account/_components/account-deleted";
import { AccountOverview, accountOpenerIds } from "@/app/(app)/account/_components/account-overview";
import { DeleteAccountSheet, type DeleteAccountSheetProps, type DeleteBlocker } from "@/app/(app)/account/_components/delete-account-sheet";
import type { Locale } from "@/strings";

const HERE = "/dev/preview#account";
const sheetHref = (sheet: string) => `/dev/preview?account=${sheet}#account`;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const okAction: FormAction = async () => {
  await wait(1500);
  return { ok: true, data: undefined };
};
const failedAction: FormAction = async () => {
  await wait(600);
  return { ok: false, error: "failed" };
};
const lateBlockAction: FormAction = async () => {
  await wait(600);
  return { ok: false, error: "forbidden" };
};

const BLOCKERS: DeleteBlocker[] = [
  { tripId: "a", tripName: "เชียงใหม่ ปีใหม่", role: "creator", todo: "unarchive", href: HERE },
  { tripId: "b", tripName: "ทริปทะเลหัวหิน", role: "holder", todo: "askCreator", href: HERE },
];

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

/** Where SUC-48's FreshSignIn goes. Not a design: just marks the slot. */
function FreshSignInStandIn() {
  return (
    <div className="grid min-h-40 place-items-center border-2 border-dashed border-ink-muted px-4 py-6 text-center text-small text-ink-muted" lang="en">
      freshSignInSlot: SUC-48 FreshSignIn goes here (sign in with LINE again)
    </div>
  );
}

const SHEET_PROPS: Record<string, Partial<DeleteAccountSheetProps>> = {
  blocked: { blockers: BLOCKERS },
  fresh: { freshSignInSlot: <FreshSignInStandIn /> },
  confirm: {},
  typed: { defaultTyped: "ลบบัญชี" },
  failed: { action: failedAction, defaultTyped: "ลบบัญชี" },
  late: { action: lateBlockAction, defaultTyped: "ลบบัญชี" },
};

function SheetFromQuery() {
  const sheet = useSearchParams().get("account");
  const props = sheet ? SHEET_PROPS[sheet] : undefined;
  if (!sheet || !props) return null;
  return (
    <DeleteAccountSheet
      key={sheet}
      blockers={[]}
      action={okAction}
      closeHref={HERE}
      openerId={accountOpenerIds.delete}
      {...props}
    />
  );
}

const SHEETS = [
  ["blocked", "blocked: Trip creator + Money holder rows"],
  ["fresh", "sign-in too old: fresh sign-in slot"],
  ["confirm", "confirm, empty"],
  ["typed", "confirm, typed"],
  ["failed", "confirm, fails"],
  ["late", "confirm, blocked late (forbidden)"],
] as const;

export function AccountDemos() {
  const [locale, setLocale] = useState<Locale>("th");
  const language = (
    <LanguageSwitch
      current={locale}
      action={(formData) => {
        const next = formData.get("locale");
        if (next === "th" || next === "en") setLocale(next);
      }}
    />
  );
  return (
    <>
      <State label="/account body (under the TopBar บัญชี) · delete opens the confirm">
        <div className="flex min-h-[720px] flex-col border-2 border-dashed border-line px-4">
          <AccountOverview
            me={{ name: "นุ่น" }}
            language={language}
            promptPayHref={HERE}
            personalAccount={null}
            claudeHref={HERE}
            exportHref="data:application/json,%7B%7D"
            deleteHref={sheetHref("confirm")}
          />
        </div>
      </State>
      <State label="delete sheet states">
        <div className="flex flex-wrap gap-2">
          {SHEETS.map(([id, label]) => (
            <Link key={id} href={sheetHref(id)} scroll={false} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              {label}
            </Link>
          ))}
        </div>
      </State>
      <State label="after the delete: signed out">
        <div className="flex min-h-[520px] flex-col border-2 border-dashed border-line px-4">
          <AccountDeleted signInHref={HERE} />
        </div>
      </State>
      <Suspense>
        <SheetFromQuery />
      </Suspense>
    </>
  );
}
