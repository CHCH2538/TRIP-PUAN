import type { ReactNode } from "react";
import { Amount } from "@/components/tp/amount";
import { AvatarStack } from "@/components/tp/avatar";
import { List, ListRow } from "@/components/tp/list-row";
import { ProgressBar } from "@/components/tp/progress-bar";
import { Section } from "@/components/tp/section";
import { format } from "@/strings";
import { PartyFace, RecalculatedNotice, TransferStatus, partyLabel } from "./settlement-parts";
import type { SettlementTransfer } from "./types";
import { useStrings } from "@/strings/use-strings";

export type SettlementListProps = {
  transfers: SettlementTransfer[];
  recalculatedOn?: string;
  /** "แชร์ความคืบหน้าในกลุ่ม" (C7 progress, no amounts on the card). Any Member. */
  shareSlot?: ReactNode;
};

/**
 * Every transfer and where it stands, for every Member (S06c progress): inside the app, so amounts
 * show. The count says how far the Trip is; the hint says what happens at the end. The Money holder's
 * part for the Pool wallet is named, never hidden behind กองกลาง.
 */
export function SettlementList({ transfers, recalculatedOn, shareSlot }: SettlementListProps) {
  const t = useStrings().settlement;
  const done = transfers.filter((x) => x.status === "received").length;
  const total = transfers.length;
  const count = format(t.section.progress, { done, total });

  return (
    <div className="pb-6">
      {recalculatedOn ? <RecalculatedNotice on={recalculatedOn} className="mt-3" /> : null}

      <div className="mt-4">
        <p className="m-0 font-display text-[26px] leading-[1.2] font-extrabold tracking-[-0.01em]">{count}</p>
        <ProgressBar value={total ? (done / total) * 100 : 100} label={count} className="mt-2.5" />
        <p className="m-0 mt-2 text-small text-ink-muted">{total === 0 ? t.list.empty : done === total ? t.list.allReceived : t.list.closeHint}</p>
      </div>

      {total > 0 ? (
        <Section title={t.list.title} aside={<span className="text-small text-ink-muted">{format(t.list.count, { count: total })}</span>}>
          <List>
            {transfers.map((x) => (
              <ListRow
                key={x.transferId}
                href={x.href}
                lead={
                  <AvatarStack className="shrink-0">
                    <PartyFace party={x.from} size="sm" />
                    <PartyFace party={x.to} size="sm" />
                  </AvatarStack>
                }
                title={format(t.list.from, { from: partyLabel(x.from, "from", t), to: partyLabel(x.to, "to", t) })}
                end={
                  <>
                    <Amount satang={x.satang} size="sm" />
                    <TransferStatus status={x.status} />
                  </>
                }
              />
            ))}
          </List>
        </Section>
      ) : null}

      {shareSlot ? <div className="mt-space-6">{shareSlot}</div> : null}
    </div>
  );
}
