import { Lock } from "lucide-react";
import { NotFoundScreen } from "@/app/_components/not-found-screen";
import { getLocale, getRequestStrings } from "@/server/locale";

// S19 inside a Trip: notFound() from any Trip page (a non-Member, a deleted Trip or Collection, a bad
// id). The server doesn't say which, so the copy covers both and points a non-Member to an Invite link.
export default async function TripNotFound() {
  await getLocale();
  const t = getRequestStrings().errors.tripNotFound;
  return <NotFoundScreen icon={Lock} title={t.title} body={t.body} />;
}
