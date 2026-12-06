import { PaySkeleton } from "@/app/(app)/_components/screen-skeletons";
import { getLocale } from "@/server/locale";

// S09 Pay, while the PromptPay QR loads.
export default async function PayLoading() {
  await getLocale();
  return (
    <main className="flex flex-1 flex-col">
      <PaySkeleton />
    </main>
  );
}
