import { ScreenSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// A Side expense, while it loads: its own skeleton, not the list's or the Trip home's (SUC-63). Generic;
// designer to review. The title is a bone, as the list's.
export default async function SideExpenseLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ScreenSkeleton />
    </main>
  );
}
