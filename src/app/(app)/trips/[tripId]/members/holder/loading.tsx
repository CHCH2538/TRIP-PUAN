import { MembersSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// "เลือกคนถือเงิน", while the Members load: the same shape as the Members screen's list.
export default async function PickMoneyHolderLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <MembersSkeleton />
    </main>
  );
}
