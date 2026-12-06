import { ScreenSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale, getRequestStrings } from "@/server/locale";

// An Advance, while it loads: its own skeleton, not My Advances' or the Trip home's (SUC-63). Generic;
// designer to review.
export default async function AdvanceLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ScreenSkeleton title={getRequestStrings().advances.detail.title} />
    </main>
  );
}
