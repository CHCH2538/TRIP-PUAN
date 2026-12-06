import { FreshSignIn, TopBar } from "@/components/tp";
import { freshSignInHref, isFreshSignIn } from "@/server/auth/fresh-sign-in";
import { freshSignInRetryFor } from "@/server/auth/fresh-sign-in-retry";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getMyPromptPayFor } from "@/server/data/account-promptpay";
import { SavedToast } from "../../trips/[tripId]/collections/[collectionId]/_components/saved-toast";
import { MyPromptPay } from "./_components/my-promptpay";
import { removeMyPromptPayAction, setMyPromptPayAction } from "./actions";
import { backHrefOf, fromTripOf, screenHrefOf, toastOf } from "./hrefs";
import { PERSONAL_ACCOUNT_DELAY_MS } from "@/server/data/receiving-account-delay";
import { getLocale, getRequestStrings } from "@/server/locale";
import { format } from "@/strings/format";

// SUC-38: the signed-in person's own PromptPay for the Settlement, on their account (used in every Trip).
// They see only their own, masked; the full ID never reaches the browser. Opened from a Trip's Members
// screen (?from=<tripId>) or directly. Remove is offered only when one is on file.
// SUC-48: changing a number on file needs a LINE sign-in in the last 10 minutes (setMyPersonalAccount refuses
// otherwise); with an older one the screen sends them through LINE first and back here. A first number
// doesn't. `?reauth=1`: a save was refused as a change (a number added after removing one).
export default async function MyPromptPayPage({ searchParams }: PageProps<"/account/promptpay">) {
  await getLocale();
  const query = await searchParams;
  const actor = await requireActor("/account/promptpay");
  const current = await getMyPromptPayFor(await getDataContext());

  const from = fromTripOf(query.from);
  const back = backHrefOf(from);
  const t = getRequestStrings().myPromptPay;
  const toast = toastOf(query.promptPay);
  // ADR 0008: a replace that waits. The number of hours is the wait rule's own.
  const waitingToast = query.promptPay === "waiting" ? format(t.toast.waiting, { hours: PERSONAL_ACCOUNT_DELAY_MS / 3_600_000 }) : null;
  const needsFresh = (current !== null || query.reauth === "1") && !isFreshSignIn(actor);
  return (
    <main className="flex flex-1 flex-col">
      <TopBar title={t.title} backHref={back} />
      {needsFresh ? (
        <FreshSignIn
          reason="myPromptPay"
          startUrl={freshSignInHref(screenHrefOf(from))}
          cancelHref={back}
          notProven={await freshSignInRetryFor(screenHrefOf(from))}
        />
      ) : (
        <MyPromptPay
          current={current}
          saveAction={setMyPromptPayAction.bind(null, from)}
          removeAction={current ? removeMyPromptPayAction.bind(null, from) : undefined}
          cancelHref={back}
        />
      )}
      {toast ? <SavedToast message={t.toast[toast]} clearHref="/account/promptpay" /> : null}
      {waitingToast ? <SavedToast message={waitingToast} clearHref="/account/promptpay" /> : null}
    </main>
  );
}
