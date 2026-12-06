import { MembersSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// S16 Members, while the list loads.
export default async function MembersLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <MembersSkeleton />
    </main>
  );
}
