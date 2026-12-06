import { ScreenSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale, getRequestStrings } from "@/server/locale";

// Change the receiving account, while it loads: its own skeleton, not the Trip home's (SUC-63).
// Generic; designer to review.
export default async function ReceivingAccountLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ScreenSkeleton title={getRequestStrings().receivingAccount.change.title} />
    </main>
  );
}
