import { LineGroupSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// LINE group link, while it loads.
export default async function LineGroupLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <LineGroupSkeleton />
    </main>
  );
}
