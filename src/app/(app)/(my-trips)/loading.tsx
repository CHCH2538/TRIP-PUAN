import { MyTripsSkeleton } from "./_components/my-trips-skeleton";
import { getLocale } from "@/server/locale";

// S02 All trips, while the Trips load.
export default async function MyTripsLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <MyTripsSkeleton />
    </main>
  );
}
