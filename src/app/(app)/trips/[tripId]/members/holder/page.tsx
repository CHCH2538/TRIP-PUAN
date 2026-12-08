import { notFound } from "next/navigation";
import { Landmark } from "lucide-react";
import { Avatar } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { Section } from "@/components/tp/section";
import { TopBar } from "@/components/tp/top-bar";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { listMembersFor } from "@/server/data/members";
import { getRequestStrings } from "@/server/locale";
import { format } from "@/strings";

// SUC-86 (designer 12288, "เลือกคนถือเงิน"): the Trip creator chooses who holds the Pool money, while the
// Money holder can still change (nothing has moved through the Pool wallet). Themselves, which opens the
// Trip account's screen; or a Member who joined with LINE, which opens today's ask on the Members screen
// (they have to accept, and choose the account, before anything changes). Anyone else, a Closed Trip, or
// a Trip whose Money holder is locked gets "not found". Nothing is written here.
export default async function PickMoneyHolderPage({
  params,
}: PageProps<"/trips/[tripId]/members/holder">) {
  const { tripId } = await params;
  const tripPath = `/trips/${encodeURIComponent(tripId)}`;
  const base = `${tripPath}/members`;
  await requireActor(`${base}/holder`);
  const page = await listMembersFor(await getDataContext(), tripId);
  if (!page || !page.isViewerCreator || page.closed || page.isMoneyHolderLocked)
    notFound();

  const t = getRequestStrings().members;
  const me = page.members.find((m) => m.isMe);
  // Only the Money holder has a Trip account to choose, so "I'll hold it" is for the creator while they hold the role.
  const iHold = me?.isMoneyHolder === true;
  const friends = page.members.filter(
    (m) => !m.isMe && !m.isLeft && !m.isMoneyHolder,
  );

  return (
    <main className="flex flex-1 flex-col pb-8">
      <TopBar title={t.pick.title} backHref={base} />
      <p className="m-0 mt-2 text-body text-pretty">{t.pick.lead}</p>
      {iHold ? (
        <List className="mt-space-4">
          <ListRow
            href={`${tripPath}/promptpay`}
            lead={
              <span
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center border-2 border-ink"
              >
                <Icon icon={Landmark} size={20} />
              </span>
            }
            title={t.pick.me}
            sub={t.pick.meSub}
            chevron
          />
        </List>
      ) : null}
      {friends.length > 0 ? (
        <Section title={t.pick.friends}>
          <List>
            {friends.map((member) => (
              <ListRow
                key={member.id}
                // A Name-only Member can't accept: no link, and the line says why. Someone already asked opens
                // today's sheet, where the request is cancelled.
                href={
                  member.isNameOnly
                    ? undefined
                    : `${base}?member=${encodeURIComponent(member.id)}&step=${member.isPendingMoneyHolder ? "actions" : "holder"}`
                }
                lead={<Avatar name={member.name} still />}
                title={member.name}
                sub={
                  member.isNameOnly
                    ? t.sheet.holderNeedsLine
                    : member.isPendingMoneyHolder
                      ? format(t.sheet.pendingHolder, { name: member.name })
                      : t.pick.friendSub
                }
                chevron={!member.isNameOnly}
              />
            ))}
          </List>
        </Section>
      ) : null}
    </main>
  );
}
