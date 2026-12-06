import { JoinSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// S05 Join, while the invite is checked.
export default async function JoinLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <JoinSkeleton />
    </main>
  );
}
