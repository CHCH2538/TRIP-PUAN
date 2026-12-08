import { FreshSignIn } from "@/components/tp/fresh-sign-in";
import { TopBar } from "@/components/tp/top-bar";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import { freshSignInHref, isFreshSignIn } from "@/server/auth/fresh-sign-in";
import { freshSignInRetryFor } from "@/server/auth/fresh-sign-in-retry";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getMyPersonalAccountFor } from "@/server/data/account-promptpay";
import { SavedToast } from "../../trips/[tripId]/collections/[collectionId]/_components/saved-toast";
import { PersonalAccountOnFile } from "../../trips/_components/my-promptpay";
import { MyPromptPay } from "./_components/my-promptpay";
import { PersonalAccountWaiting } from "./_components/personal-account-waiting";
import { cancelMyPersonalAccountChangeAction, removeMyPromptPayAction, setMyPromptPayAction } from "./actions";
import { backHrefOf, fromTripOf, screenHrefOf, toastOf } from "./hrefs";
import { PERSONAL_ACCOUNT_DELAY_MS } from "@/server/data/receiving-account-delay";
import { getLocale, getRequestStrings } from "@/server/locale";
import { format } from "@/strings/format";

/** A masked method as a few words for a React key: the kind and the masked value, never a whole number or name. */
const maskedKeyOf = (method: MaskedReceivingMethod | null): string =>
  method === null ? "none" : method.kind === "bank" ? `bank:${method.account.bankCode}:${method.account.last4}:${method.account.shortName}` : `promptpay:${method.masked}`;

// SUC-38, SUC-87: the signed-in person's own Personal account for the Settlement (used in every Trip):
// PromptPay or a bank account. They see only their own, masked; the full number never reaches the
// browser. Opened from a Trip's Members screen (?from=<tripId>) or directly. Remove is offered only when
// one is on file.
// SUC-48, ADR 0008 §4: every set, the first too, needs a LINE sign-in in the last 10 minutes
// (setMyPersonalAccount refuses otherwise). What is typed can't be carried through LINE, so with an older
// sign-in the screen sends them through LINE first and back here, before the fields.
// ADR 0008 §6: a replaced account that waits shows above either, with its cancel, on a normal session.
export default async function MyPromptPayPage({ searchParams }: PageProps<"/account/promptpay">) {
  await getLocale();
  const query = await searchParams;
  const actor = await requireActor("/account/promptpay");
  const account = await getMyPersonalAccountFor(await getDataContext());
  const current = account?.method ?? null;
  const waitHours = PERSONAL_ACCOUNT_DELAY_MS / 3_600_000;

  const from = fromTripOf(query.from);
  const back = backHrefOf(from);
  const t = getRequestStrings().myPromptPay;
  const toast = toastOf(query.promptPay);
  // ADR 0008: a replace that waits. The number of hours is the wait rule's own.
  const waitingToast = query.promptPay === "waiting" ? format(t.toast.waiting, { hours: waitHours }) : null;
  const needsFresh = !isFreshSignIn(actor);
  // A save redirects to this same route, so React would keep the form's state: the fields open, with the
  // whole number and name just typed. This key changes whenever what is on file changes (a save, a
  // replace that waits, a cancel, a remove) and with the redirect's own answer (a new account can mask
  // the same as the old one), so the form starts again from the masked values. Masked values only.
  const formKey = [maskedKeyOf(current), account?.waiting ? `${account.waiting.method.kind}:${account.waiting.effectiveAt}` : "none", toast ?? (waitingToast ? "waiting" : "")].join("|");
  return (
    <main className="flex flex-1 flex-col">
      <TopBar title={t.title} backHref={back} />
      {/* SUC-86 (designer 12326): so nobody takes this screen for the Trip account's. */}
      <p className="m-0 mt-1 text-small text-ink-muted">{t.screenLine}</p>
      <PersonalAccountWaiting
        waiting={account?.waiting ?? null}
        current={current}
        waitHours={waitHours}
        cancelAction={cancelMyPersonalAccountChangeAction}
        className="mt-4"
      />
      {needsFresh ? (
        <>
          {current ? <PersonalAccountOnFile method={current} /> : null}
          <FreshSignIn
            reason="myPromptPay"
            startUrl={freshSignInHref(screenHrefOf(from))}
            cancelHref={back}
            notProven={await freshSignInRetryFor(screenHrefOf(from))}
          />
        </>
      ) : (
        <MyPromptPay
          key={formKey}
          current={current}
          saveAction={setMyPromptPayAction.bind(null, from)}
          removeAction={current ? removeMyPromptPayAction.bind(null, from) : undefined}
          cancelHref={back}
          waitHours={waitHours}
          waitsAfterRemove={account?.rowWithNoMethodInUse ?? false}
        />
      )}
      {toast ? <SavedToast message={t.toast[toast]} clearHref="/account/promptpay" /> : null}
      {waitingToast ? <SavedToast message={waitingToast} clearHref="/account/promptpay" /> : null}
    </main>
  );
}
