"use client";

import { useState, useTransition } from "react";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { ChangedNotice, type ChangedNoticeProps } from "@/components/tp/changed-notice";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { Section } from "@/components/tp/section";
import { Toast } from "@/components/tp/toast";
import { Check, Clock } from "lucide-react";
import type { ActionResult } from "@/lib/action-result";
import type { MembersPage } from "@/server/data/members";
import { format } from "@/strings/format";
import { approveClaimAction, rejectClaimAction } from "../actions";
import { useText } from "@/strings/text";
import { members as thMembers } from "@/strings/th/members";

type Props = { tripId: string; claims: MembersPage["pendingClaims"] };

/**
 * S16, Trip creator only: people who picked a Name-only Member that already has money recorded.
 * They get in only when the Trip creator says OK. Names only; the claimant's LINE user stays on the server.
 */
export function PendingClaims({ tripId, claims }: Props) {
  const t = useText("members", thMembers);
  const [error, setError] = useState<string | ChangedNoticeProps | null>(null);
  const [toast, setToast] = useState("");
  const [pending, startTransition] = useTransition();
  /** The one button at work: only it spins, the rest wait (disabled) until it is done. */
  const [running, setRunning] = useState<{ claimId: string; action: "approve" | "reject" } | null>(null);

  const run = (claimId: string, which: "approve" | "reject", action: () => Promise<ActionResult>, done: string) => {
    setRunning({ claimId, action: which });
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setError(null);
        setToast(done);
        return;
      }
      setError(result.error === "forbidden" ? t.errors.forbidden : t.errors.failed);
    });
  };

  const busyProps = (claimId: string, action: "approve" | "reject") => {
    // busy stays set (false) so each button keeps its status region ready; only the running one fills it.
    if (!pending || !running) return { busy: false };
    return running.claimId === claimId && running.action === action ? { busy: true } : { busy: false, disabled: true };
  };

  return (
    <>
      {claims.length > 0 ? (
        <Section title={t.claims.heading} className="mb-4">
          {typeof error === "string" ? (
          <Banner live="alert" title={error} className="mt-3" />
        ) : error ? (
          <ChangedNotice {...error} className="mt-3" />
        ) : null}
          <List className="mt-2">
            {claims.map((claim) => {
              const names = { claimant: claim.claimantName, member: claim.memberName };
              return (
                <ListRow
                  key={claim.id}
                  lead={<RowIcon icon={Clock} />}
                  title={format(t.claims.row, names)}
                  sub={
                    <>
                      {/* Several claims can wait at once: none of them is the screen's one primary. */}
                      <span className="block">{format(t.claims.sub, names)}</span>
                      <span className="mt-2 flex gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          {...busyProps(claim.id, "reject")}
                          onClick={() => run(claim.id, "reject", () => rejectClaimAction({ tripId, claimId: claim.id }), t.claims.rejected)}
                        >
                          {t.claims.reject}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={Check}
                          {...busyProps(claim.id, "approve")}
                          onClick={() =>
                            run(claim.id, "approve", () => approveClaimAction({ tripId, claimId: claim.id }), format(t.claims.approved, names))
                          }
                        >
                          {t.claims.approve}
                        </Button>
                      </span>
                    </>
                  }
                />
              );
            })}
          </List>
        </Section>
      ) : null}
      <Toast message={toast} onDismiss={() => setToast("")} />
    </>
  );
}
