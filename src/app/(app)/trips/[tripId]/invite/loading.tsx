import { InviteSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// S04 Invite, while the Invite link loads.
export default async function InviteLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col pb-8">
      <InviteSkeleton />
    </main>
  );
}
