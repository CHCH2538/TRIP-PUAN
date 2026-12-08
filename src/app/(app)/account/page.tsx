import { FreshSignIn } from "@/components/tp/fresh-sign-in";
import { LanguageSwitch } from "@/components/tp/language-switch";
import { TopBar } from "@/components/tp/top-bar";
import { setLocaleAction } from "@/app/locale-action";
import { freshSignInHref, isFreshSignIn } from "@/server/auth/fresh-sign-in";
import { freshSignInRetryFor } from "@/server/auth/fresh-sign-in-retry";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getMyPersonalAccountFor } from "@/server/data/account-promptpay";
import { getDeleteBlockersFor, type DeleteBlockerRecord } from "@/server/data/account-delete";
import { getLocale, getRequestStrings } from "@/server/locale";
import { AccountOverview, accountOpenerIds } from "./_components/account-overview";
import { DeleteAccountSheet, type DeleteBlocker } from "./_components/delete-account-sheet";
import { deleteAccountAction } from "./actions";

const HERE = "/account";
const DELETE_HREF = "/account?delete=1";

/** Where a blocking Trip is handed over: the Trip creator closes it in its settings; a Money holder asks them. */
const blockerOf = (b: DeleteBlockerRecord): DeleteBlocker => ({
  ...b,
  href: b.role === "holder" ? `/trips/${b.tripId}` : `/trips/${b.tripId}/settings`,
});

// S18 (SUC-54): the signed-in person's account. Their LINE profile, language, My PromptPay, a download of
// their own data (/api/account/export) and, behind ?delete=1, deleting the account. The sheet asks for a
// fresh LINE sign-in first; deleteAccount checks it, the typed phrase and the blockers again on submit.
export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const query = await searchParams;
  const actor = await requireActor(HERE);
  const locale = await getLocale();
  const t = getRequestStrings().account;
  const personalAccount = await getMyPersonalAccountFor(await getDataContext());

  let sheet = null;
  if (query.delete === "1") {
    const blockers = await getDeleteBlockersFor(await getDataContext());
    const fresh = isFreshSignIn(actor);
    sheet = (
      <DeleteAccountSheet
        blockers={(blockers ?? []).map(blockerOf)}
        action={deleteAccountAction}
        closeHref={HERE}
        freshSignInSlot={fresh ? undefined : <FreshSignIn reason="deleteAccount" startUrl={freshSignInHref(DELETE_HREF)} cancelHref={HERE} notProven={await freshSignInRetryFor(DELETE_HREF)} />}
        openerId={accountOpenerIds.delete}
      />
    );
  }

  return (
    <main className="flex flex-1 flex-col">
      <TopBar title={t.title} backHref="/" />
      <AccountOverview
        me={{ name: actor.name }}
        language={<LanguageSwitch current={locale} action={setLocaleAction} />}
        promptPayHref="/account/promptpay"
        personalAccount={personalAccount?.method ?? null}
        personalAccountWaiting={personalAccount?.waiting ?? null}
        claudeHref="/account/claude"
        exportHref="/api/account/export"
        deleteHref={DELETE_HREF}
      />
      {sheet}
    </main>
  );
}
