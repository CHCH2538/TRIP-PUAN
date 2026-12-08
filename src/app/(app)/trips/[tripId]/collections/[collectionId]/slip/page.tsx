import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { Banner } from "@/components/tp/banner";
import { TopBar } from "@/components/tp/top-bar";
import { buttonVariants } from "@/components/tp/button-variants";
import { bangkokToday } from "@/domain/trip-phase";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getSlipPageFor } from "@/server/data/slips";
import { sendSlipAction } from "./actions";
import { SlipSender } from "./_components/slip-sender";
import { collectionLabel, SlipStatus } from "./_components/slip-status";
import type { SlipContext } from "./_components/types";
import { getLocale, getRequestStrings } from "@/server/locale";

// S09 upload and S10: the viewer's own Slip for this Collection. Members only ("not found" otherwise).
// The latest Slip's state shows by default; `?new=1` (from the Pay sheet, "ส่งสลิปใหม่" and "จ่ายส่วนที่
// เหลือ") opens the picker while something is still owed and nothing waits. Nothing in the URL sets an amount.
export default async function SlipPage({ params, searchParams }: PageProps<"/trips/[tripId]/collections/[collectionId]/slip">) {
  await getLocale();
  const { tripId, collectionId } = await params;
  const query = await searchParams;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const collectionPath = `${tripPath}/collections/${encodeURIComponent(collectionId)}`;
  await requireActor(`${collectionPath}/slip`);
  const view = await getSlipPageFor(await getDataContext(), tripId, collectionId);
  if (!view) notFound();
  // A Left member (SUC-26) sends no Slip: the Money holder records what they pay. Their row on the
  // Collection still shows where they stand.
  if (view.viewOnly) redirect(collectionPath);

  const t = getRequestStrings();
  const title = collectionLabel(view.collection.number, view.collection.name ?? undefined, t.slip);
  const context: SlipContext = {
    collectionNumber: view.collection.number,
    collectionName: view.collection.name ?? undefined,
    satang: view.remainingSatang,
    holder: { displayName: view.holderName },
    today: bangkokToday(),
    tripHref: tripPath,
    payHref: `${collectionPath}/pay`,
  };
  const { slip } = view;
  const wantsNew = query.new === "1" || slip.status === "none";
  const canSend = view.remainingSatang > 0 && slip.status !== "waiting";

  let body;
  if (wantsNew && canSend && view.isHolderChanging) {
    // Nothing to do here until the new Money holder answers: offer the way back to the Trip.
    body = (
      <div className="grid gap-4">
        <Banner variant="info" title={t.pay.holderChangingTitle} body={t.pay.holderChangingBody} className="mt-2" />
        <Link href={tripPath} className={buttonVariants({ variant: "secondary", block: true })}>
          {t.slip.backToTrip}
        </Link>
      </div>
    );
  } else if (wantsNew && canSend) {
    body = (
      <SlipSender
        {...context}
        action={sendSlipAction.bind(null, tripId, collectionId)}
        previousRejection={slip.status === "rejected" ? { reason: slip.reason } : undefined}
      />
    );
  } else if (slip.status === "none") {
    redirect(collectionPath);
  } else {
    body = <SlipStatus {...context} slip={slip} newSlipHref={`${collectionPath}/slip?new=1`} />;
  }

  return (
    <main className="flex flex-1 flex-col pb-4">
      <TopBar title={title} backHref={collectionPath} />
      {body}
    </main>
  );
}
