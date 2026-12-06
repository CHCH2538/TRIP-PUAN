import { SettingsSkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// Trip settings, while they load.
export default async function SettingsLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col">
      <SettingsSkeleton />
    </main>
  );
}
