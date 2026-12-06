import { ScreenSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale, getRequestStrings } from "@/server/locale";

// A Side expense, while it loads: its own skeleton, not the list's or the Trip home's (SUC-63). Generic;
// designer to review.
export default async function SideExpenseLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ScreenSkeleton title={getRequestStrings().sideExpenses.detail.title} />
    </main>
  );
}
