import { UnverifiedConsent, UnverifiedFreshSignIn, UnverifiedLimit } from "@/app/oauth/authorize/_components/unverified-consent";
import { PersonalAccountWaitingBanner } from "@/app/(app)/trips/[tripId]/_components/personal-account-waiting-banner";
import { TripDeletedScreen } from "@/app/(app)/trips/_components/trip-deleted-screen";
import { getLocale } from "@/server/locale";

const none = async () => {
  "use server";
  return { ok: false as const, error: "failed" as const };
};
const who = { host: "a-very-long-subdomain.assistant.example.com", returnsToHost: "a-very-long-subdomain.assistant.example.com" };
const summary = { ...who, path: "/oauth/client-metadata.json", claimedName: "Super Trip Assistant Pro", signedInAs: "Alexandria Montgomery-Featherstone", askedWrite: true };

// THROWAWAY (UI walk branch, never merge): parts with no page that sample data can open.
export default async function Extra() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <section id="x-consent"><UnverifiedConsent {...summary} allowAction={none} denyAction={none} /></section>
      <section id="x-limit" className="mt-20"><UnverifiedLimit {...summary} denyAction={none} /></section>
      <section id="x-fresh" className="mt-20"><UnverifiedFreshSignIn {...who} startUrl="#" notProven={undefined} denyAction={none} /></section>
      <section id="x-wait" className="mt-20"><PersonalAccountWaitingBanner effectiveAt={new Date(Date.now() + 3_000_000).toISOString()} /></section>
      <section id="x-deleted" className="mt-20 flex min-h-[600px] flex-col"><TripDeletedScreen /></section>
    </main>
  );
}
