import { SlipSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// S10 Send a Slip, while it loads: its own shape, not the Collection's (SUC-63).
export default async function SlipLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-4">
      <SlipSkeleton />
    </main>
  );
}
