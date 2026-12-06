import { NewTripSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// S03 Create trip, while the form loads.
export default async function NewTripLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col">
      <NewTripSkeleton />
    </main>
  );
}
