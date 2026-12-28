import { getDataContext } from "@/server/data";
import { appwriteSlipImages } from "@/server/data/slip-images";
import { getSlipImageFor } from "@/server/data/slips";
import { slipImageResponse } from "@/server/slip-image-response";

export const dynamic = "force-dynamic";

/**
 * A Slip's image (SUC-12). Auth: the session. Only the Member who sent it and the Money holder get
 * it (SUC-117); anyone else, the Trip creator included, gets the same 404 as a Slip that doesn't exist.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/trips/[tripId]/slips/[slipId]/image">) {
  const { tripId, slipId } = await params;
  return slipImageResponse(await getSlipImageFor(await getDataContext(), appwriteSlipImages(), tripId, slipId));
}
