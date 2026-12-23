import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Archive, Clock, Link as LinkIcon, Lock } from "lucide-react";
import { Avatar } from "@/components/tp/avatar";
import { buttonVariants } from "@/components/tp/button-variants";
import { ResultState, type ResultStateProps } from "@/components/tp/result-state";
import { formatDateRange } from "@/domain/dates";
import { requireActor } from "@/server/auth/session";
import { getDataContext } from "@/server/data";
import { getJoinPreview } from "@/server/data/members";
import { MAX_OPEN_TRIPS } from "@/server/data/trips";
import { format } from "@/strings";
import { TripLookCover } from "../../_components/trip-look-cover";
import { JoinForm } from "./_components/join-form";
import { getLocale, getRequestStrings } from "@/server/locale";

// The token is a bearer secret: keep the page out of search engines. next.config.ts also sends
// Referrer-Policy: no-referrer on /join/*, so the token never leaves in a Referer header.
export const metadata: Metadata = { robots: { index: false, follow: false } };

// S05 Join trip. The link is /join/<token>. Signed-out visitors are sent through LINE sign-in by the
// proxy and come back here (returnTo).
export default async function JoinPage({ params }: PageProps<"/join/[token]">) {
  const locale = await getLocale();
  const { token } = await params;
  await requireActor(`/join/${encodeURIComponent(token)}`);
  const preview = await getJoinPreview(await getDataContext(), token);
  const t = getRequestStrings().members.join;

  if (preview.state === "member") redirect(`/trips/${encodeURIComponent(preview.tripId)}`);
  if (preview.state === "invalid") return <Result icon={LinkIcon} tone="error" title={t.invalidTitle} body={t.invalidBody} />;
  if (preview.state === "closed") {
    return <Result icon={Lock} title={t.closedTitle} body={format(t.closedBody, { name: preview.tripName })} />;
  }
  if (preview.state === "archived") {
    const archived = getRequestStrings().tripLifecycle.join;
    return <Result icon={Archive} title={archived.archivedTitle} body={archived.archivedBody} />;
  }
  if (preview.state === "claim-pending") {
    return (
      <Result icon={Clock} glyph="dash" title={t.pendingTitle} body={format(t.pendingBody, { name: preview.memberName, trip: preview.tripName })} />
    );
  }

  const { trip, inviterName, memberNames, unclaimed } = preview;
  return (
    <main className="flex flex-1 flex-col pb-8">
      <TripLookCover look={trip.look} height={unclaimed.length > 0 ? 120 : 176} codeSize={unclaimed.length > 0 ? 92 : 124} bleed className="-mx-4" />
      <p className="m-0 mt-4 text-small text-ink-muted">{inviterName ? format(t.invitedBy, { name: inviterName }) : t.invited}</p>
      <h1 className="m-0 text-heading">{trip.name}</h1>
      <p className="m-0 text-small text-ink-muted">
        {trip.destination} · {formatDateRange(trip.startDate, trip.endDate, locale)}
      </p>
      {unclaimed.length === 0 ? (
        <section className="mt-space-5 border-t-2 border-ink pt-3">
          <h2 className="m-0 text-section">{format(t.membersNow, { count: memberNames.length })}</h2>
          <ul className="m-0 mt-3 flex list-none flex-wrap gap-3 p-0">
            {memberNames.map((name, i) => (
              <li key={i} className="flex w-16 flex-col items-center gap-1 text-center text-small">
                <Avatar name={name} still />
                {/* Two lines, so most Thai names show whole instead of being cut to a few letters. */}
                <span className="line-clamp-2 w-full break-words">{name}</span>
              </li>
            ))}
          </ul>
          <p className="m-0 mt-4 text-small text-ink-muted">{preview.isNoPool ? getRequestStrings().noPool.join : t.whatYouSee}</p>
        </section>
      ) : null}
      <JoinForm token={token} inviterName={inviterName} unclaimed={unclaimed} maxOpenTrips={MAX_OPEN_TRIPS} />
    </main>
  );
}

/** S05 invite invalid, Trip closed or claim pending: the shared result screen, whose one way on is My Trips. */
function Result(props: Pick<ResultStateProps, "icon" | "tone" | "glyph" | "title" | "body">) {
  const t = getRequestStrings().members.join;
  return (
    <main className="flex flex-1 flex-col pb-8">
      <ResultState
        {...props}
        as="h1"
        className="flex-1"
        action={
          <Link href="/" className={buttonVariants({ block: true })}>
            {t.toMyTrips}
          </Link>
        }
      />
    </main>
  );
}
