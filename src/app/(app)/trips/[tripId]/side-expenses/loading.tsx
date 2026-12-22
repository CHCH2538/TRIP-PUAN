import { ScreenSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// Side expenses, while they load: their own skeleton, not the Trip home's (SUC-63). Generic; designer to review.
// The title is a bone: it is จ่ายแยก, or รายจ่าย on a no-pool Trip (SUC-113), and only the page knows which.
export default async function SideExpensesLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ScreenSkeleton />
    </main>
  );
}
