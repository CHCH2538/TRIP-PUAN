import { ScreenSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale, getRequestStrings } from "@/server/locale";

// Approvals, while they load: their own skeleton, not the Trip home's (SUC-63). Generic; designer to review.
export default async function ApprovalsLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ScreenSkeleton title={getRequestStrings().approvals.title} />
    </main>
  );
}
