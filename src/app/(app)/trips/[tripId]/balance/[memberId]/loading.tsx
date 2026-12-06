import { ScreenSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// A Member's Balance, while it loads: its own skeleton, not the Trip home's (SUC-63). The title names
// the Member (data), so it is a bone. Generic; designer to review.
export default async function BalanceLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ScreenSkeleton />
    </main>
  );
}
