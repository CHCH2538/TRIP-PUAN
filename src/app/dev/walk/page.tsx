import { headers } from "next/headers";
import { sampleIds } from "@/walk/sample-db";
import { shotList } from "./list";
import { Walk } from "./walk";

// THROWAWAY (UI walk branch, never merge): opens every page with sample data at phone widths, and measures it.
export default async function WalkPage() {
  await headers();
  const { ids, errors } = await sampleIds();
  return (
    <div className="fixed inset-0 z-[100] overflow-auto bg-white text-black">
      <Walk shots={shotList(ids)} errors={errors} info={{ settling: ids.settlingParties ?? "", transfers: ids.settlingTransfers ?? "" }} />
    </div>
  );
}
