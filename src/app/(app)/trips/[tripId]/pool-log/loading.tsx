import { PoolLogSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// S12 Pool log, while its entries load.
export default async function PoolLogLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <PoolLogSkeleton />
    </main>
  );
}
