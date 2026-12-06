import { NewCollectionSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// S07 New Collection, while the form loads.
export default async function NewCollectionLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <NewCollectionSkeleton />
    </main>
  );
}
