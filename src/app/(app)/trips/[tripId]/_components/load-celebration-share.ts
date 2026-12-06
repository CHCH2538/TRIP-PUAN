import "server-only";
import { collectionName } from "@/domain/collection-name";
import type { ShareMessage } from "@/domain/share-cards";
import { appUrl } from "@/server/app-url";
import { findCelebrationToShareFor } from "@/server/data/celebrations-sent";
import { listCollectionRows } from "@/server/data/collections";
import type { MutationContext } from "@/server/data/mutation";
import { celebrationCardFor, defaultCardDeps } from "@/server/line/celebrations";
import { format } from "@/strings";
import { getRequestStrings } from "@/server/locale";

/** A celebration card to share, and LINE's share link for wherever the picker can't open. */
export type CelebrationToShareView = { title: string; messages: ShareMessage[]; fallbackUrl: string };

/**
 * SUC-45 fallback, on a confirmation's result (S14 after confirming, S08 after recording): the
 * celebration card this confirmation earned didn't reach the group by itself (no linked group, the
 * month's push quota, or LINE refused), so the person who confirmed can send the same card. The query
 * only names the payment: whether there is one comes from the records. Null otherwise, or on any error:
 * the result screen shows without it.
 */
export async function loadCelebrationShare(ctx: MutationContext, tripId: string, paymentId: unknown): Promise<CelebrationToShareView | null> {
  if (typeof paymentId !== "string") return null;
  try {
    const share = await findCelebrationToShareFor(ctx, tripId, paymentId);
    const card = share && (await celebrationCardFor(defaultCardDeps(ctx.db), tripId, share));
    if (!share || !card) return null;
    const tripPath = `/trips/${encodeURIComponent(tripId)}`;
    const openPath = share.kind === "all" ? tripPath : `${tripPath}/collections/${encodeURIComponent(share.collectionId)}`;
    const text = `${String(card.altText)}\n${appUrl(openPath)}`;
    const s = getRequestStrings();
    let title = s.share.celebration.titleAll;
    if (share.kind === "collection") {
      const row = (await listCollectionRows(ctx.db, tripId)).find((c) => c.$id === share.collectionId);
      if (!row) return null;
      const collection = collectionName(row.name, row.number, s);
      title = format(s.share.celebration.titleCollection, { collection });
    }
    return { title, messages: [card as ShareMessage], fallbackUrl: `https://line.me/R/share?text=${encodeURIComponent(text)}` };
  } catch (error) {
    console.error("Celebration share failed:", error instanceof Error ? error.name : "unknown error");
    return null;
  }
}
