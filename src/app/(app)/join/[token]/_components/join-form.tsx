"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogIn, Plus } from "lucide-react";
import { Avatar } from "@/components/tp/avatar";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice, type ChangedNoticeProps } from "@/components/tp/changed-notice";
import { RadioChoices } from "@/components/tp/choice";
import { RowIcon } from "@/components/tp/list-row";
import { format } from "@/strings/format";
import { joinTripAction } from "../actions";
import { useText } from "@/strings/text";
import { limits as thLimits } from "@/strings/th/limits";
import { members as thMembers } from "@/strings/th/members";

const NEW_PERSON = "new";

type Props = {
  token: string;
  inviterName: string | null;
  /** Name-only Members nobody has claimed. With none, the form is just the Join button. */
  unclaimed: Array<{ id: string; name: string; hasMoneyRecorded: boolean }>;
  maxOpenTrips: number;
};

/**
 * S05: Join, or (when the Trip has unclaimed name-only Members) pick your name first. Joining as
 * someone new is always a choice and is the default, so nobody takes a name by accident.
 */
export function JoinForm({ token, inviterName, unclaimed, maxOpenTrips }: Props) {
  const strings = { members: useText("members", thMembers), limits: useText("limits", thLimits) };
  const t = strings.members.join;
  const router = useRouter();
  const [choice, setChoice] = useState(NEW_PERSON);
  const [error, setError] = useState<string | ChangedNoticeProps | null>(null);
  const [pending, startTransition] = useTransition();
  const claimed = unclaimed.find((m) => m.id === choice);

  const join = () => {
    startTransition(async () => {
      const result = await joinTripAction(claimed ? { token, claimMemberId: claimed.id } : { token });
      // Joining redirects. What comes back: a claim waiting for the Trip creator (the page then shows
      // that), too many open Trips, the link died, or someone took the name first.
      if (result.ok) {
        router.refresh();
        return;
      }
      if (result.error === "invalid" && result.issues.some((i) => i.code === "too_many_trips")) {
        setError(format(t.tooManyTrips, { max: maxOpenTrips }));
        return;
      }
      if (result.error === "invalid" && result.issues.some((i) => i.code === "already_claimed")) {
        setChoice(NEW_PERSON);
        setError(t.claimTaken);
        router.refresh();
        return;
      }
      if (result.error === "rate_limited") setError(strings.limits.tryLater);
      else setError(strings.members.errors[result.error === "failed" ? "failed" : "forbidden"]);
      router.refresh();
    });
  };

  return (
    <>
      {unclaimed.length > 0 ? (
        <section className="mt-space-5 border-t-2 border-ink pt-3">
          <h2 id="claim-heading" className="m-0 text-section">
            {inviterName ? format(t.claimHeading, { name: inviterName }) : t.claimHeadingAnon}
          </h2>
          <p className="m-0 mt-2 mb-3 text-small text-ink-muted">{t.claimHelp}</p>
          <RadioChoices
            layout="list"
            labelledBy="claim-heading"
            value={choice}
            onValueChange={setChoice}
            options={[
              ...unclaimed.map((m) => ({
                value: m.id,
                label: m.name,
                // Whether money is recorded, never how much: the person isn't a Member yet (A-32).
                sub: [inviterName ? format(t.claimAddedByName, { name: inviterName }) : t.claimAddedBy, m.hasMoneyRecorded ? t.claimHasMoney : null]
                  .filter(Boolean)
                  .join(" · "),
                lead: <Avatar name={m.name} size="sm" still />,
              })),
              { value: NEW_PERSON, label: t.newPerson, sub: t.newPersonSub, lead: <RowIcon icon={Plus} direction="in" size="sm" /> },
            ]}
          />
        </section>
      ) : null}
      {typeof error === "string" ? (
          <Banner live="alert" title={error} className="mt-4" />
        ) : error ? (
          <ChangedNotice {...error} className="mt-4" />
        ) : null}
      <div className="mt-auto pt-6">
        <Button block icon={LogIn} busy={pending} onClick={join}>
          {claimed ? format(t.joinAs, { name: claimed.name }) : t.join}
        </Button>
      </div>
    </>
  );
}
