import { ScreenSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale, getRequestStrings } from "@/server/locale";

// Side expenses, while they load: their own skeleton, not the Trip home's (SUC-63). Generic; designer to review.
export default async function SideExpensesLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ScreenSkeleton title={getRequestStrings().sideExpenses.list.title} />
    </main>
  );
}
