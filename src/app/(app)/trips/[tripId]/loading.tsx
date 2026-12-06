import { TripHomeSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// S06 Trip home, while the Trip loads. Every page under the Trip without its own loading.tsx would fall back
// to this one, so each of them has its own (loading-coverage.test.ts checks it, SUC-63).
export default async function TripHomeLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col">
      <TripHomeSkeleton />
    </main>
  );
}
