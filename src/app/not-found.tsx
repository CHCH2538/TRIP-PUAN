import { Search } from "lucide-react";
import { NotFoundScreen } from "@/app/_components/not-found-screen";
import { getLocale, getRequestStrings } from "@/server/locale";

// S19 bad link: any URL the app doesn't have, and notFound() outside a Trip.
export default async function NotFound() {
  await getLocale();
  const t = getRequestStrings().errors.notFound;
  return <NotFoundScreen icon={Search} tone="error" title={t.title} body={t.body} />;
}
