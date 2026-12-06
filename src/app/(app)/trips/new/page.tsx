import { requireActor } from "@/server/auth/session";
import { getReadContext } from "@/server/data";
import { getMyPersonalAccountFor } from "@/server/data/account-promptpay";
import { MAX_OPEN_TRIPS } from "@/server/data/trips";
import { accountRowText } from "../_components/receiving-method-text";
import { CreateTripForm } from "./_components/create-trip-form";
import { getLocale, getRequestStrings } from "@/server/locale";

// S03 Create trip. The creator becomes the first Member, and holds the Money holder role: for good when
// they choose the Trip account here, or until another Member accepts it (SUC-86).
export default async function NewTripPage() {
  await getLocale();
  const actor = await requireActor("/trips/new");
  // SUC-86: "use my Personal account" is offered only when one is in use. The page carries its masked
  // form only (ADR 0008 section 7); choosing it sends the choice, and the server copies the account.
  const personal = (await getMyPersonalAccountFor(await getReadContext()))?.method ?? null;
  const strings = getRequestStrings();
  const personalAccount = personal ? accountRowText(personal, strings) : undefined;
  return (
    <main className="flex flex-1 flex-col">
      <CreateTripForm creatorName={actor.name} maxOpenTrips={MAX_OPEN_TRIPS} personalAccount={personalAccount} />
    </main>
  );
}
