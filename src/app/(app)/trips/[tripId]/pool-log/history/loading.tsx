import { ChangeHistorySkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// S12 Change history, while it loads.
export default async function ChangeHistoryLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ChangeHistorySkeleton />
    </main>
  );
}
