import { notFound } from "next/navigation";
import { TopBar } from "@/components/tp/top-bar";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getGroupLinkFor } from "@/server/data/group-links";
import { LineGroupPanel } from "./_components/line-group-panel";
import { getLocale, getRequestStrings } from "@/server/locale";

const bangkokTime = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false });

// ผูกกลุ่ม LINE (SUC-16): the Trip creator gets the one-time code to type in the Trip's group chat,
// or unlinks it. On a Closed Trip only the unlink (SUC-28). Anyone else, or an archived Trip, gets
// "not found", like a Trip they can't see.
export default async function LineGroupPage({ params }: PageProps<"/trips/[tripId]/line-group">) {
  await getLocale();
  const { tripId } = await params;
  await requireActor(`/trips/${encodeURIComponent(tripId)}/line-group`);
  const link = await getGroupLinkFor(await getDataContext(), tripId);
  if (!link) notFound();

  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={getRequestStrings().lineGroup.title} backHref={`/trips/${encodeURIComponent(tripId)}/settings`} />
      <LineGroupPanel
        tripId={tripId}
        isLinked={link.isLinked}
        code={link.code ? { code: link.code.code, expiresAt: bangkokTime.format(new Date(link.code.expiresAt)) } : null}
        closed={link.closed}
      />
    </main>
  );
}
