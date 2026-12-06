import { CollectionSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// S08 Collection, while it loads.
export default async function CollectionLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <CollectionSkeleton />
    </main>
  );
}
