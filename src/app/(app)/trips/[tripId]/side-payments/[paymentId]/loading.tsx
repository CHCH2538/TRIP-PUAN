import { ScreenSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale, getRequestStrings } from "@/server/locale";

// One Side payment, while it loads: its own skeleton, not the Trip home's (SUC-63). Generic; designer to review.
export default async function SidePaymentLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ScreenSkeleton title={getRequestStrings().sidePayments.title} />
    </main>
  );
}
