import type { ReactNode } from "react";
import Link from "next/link";
import { Handshake, Landmark } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { ProgressBar } from "@/components/tp/progress-bar";
import { Section } from "@/components/tp/section";
import { buttonVariants } from "@/components/tp/button-variants";
import { cn } from "@/lib/utils";
import { format } from "@/strings";
import { StartSettlement } from "./start-settlement";
import { PartyFace, RecalculatedNotice, TransferStatus, partyName } from "./settlement-parts";
import { isMine, type SettlementAction, type SettlementTransfer } from "./types";
import type { FormAction } from "../../collections/_components/types";
import { useStrings } from "@/strings/use-strings";

export type SettlementSectionProps =
  | {
      started: false;
      /** The Trip creator or the Money holder: they start it. */
      canStart: boolean;
      /** With canStart. Works out the transfers and stores them; on success the page renders again with them. */
      startAction?: FormAction;
      /** Everyone else waits for them: the Trip creator's and the Money holder's names. */
      starterNames: string[];
      /** SUC-113: a no-pool Trip has no Pool wallet to share out. */
      isNoPool?: boolean;
    }
  | {
      started: true;
      /** Every transfer of the Settlement, in the order the server made them. */
      transfers: SettlementTransfer[];
      /** Every transfer, for everyone (S06c progress). */
      listHref: string;
      /** "YYYY-MM-DD": a record changed after the Settlement was made, and the rest was worked out again. */
      recalculatedOn?: string;
      /**
       * For a viewer who receives money and has no Receiving method on file: the way in to add one
       * (MyPromptPayRow, SUC-38). Leave out otherwise.
       */
      myPromptPaySlot?: ReactNode;
      /**
       * SUC-87, for a viewer who receives money and has one: what the people paying them see, masked
       * ("กสิกรไทย ···· 7890"), and the way to change it.
       */
      shownAs?: { method: string; changeHref: string };
    };

/**
 * The Settlement on the Trip home, Settling phase (S06c). Before it starts: what it does and one
 * button, for the Trip creator and the Money holder; everyone else is told whom it waits for. Then:
 * what I receive and the whole Trip's count. What I pay is the pay box above it (SUC-102).
 */
export function SettlementSection(props: SettlementSectionProps) {
  const strings = useStrings();
  const t = strings.settlement;

  if (!props.started) {
    return (
      <Section title={t.start.title}>
        {props.canStart && props.startAction ? (
          <>
            <p className="m-0 mt-1.5 text-body text-pretty">{props.isNoPool ? strings.noPool.home.settleBody : t.start.body}</p>
            <StartSettlement action={props.startAction} />
          </>
        ) : (
          <p className="m-0 mt-1.5 flex items-start gap-2 text-body text-ink-muted">
            <Icon icon={Handshake} className="mt-0.5 shrink-0" />
            {format(t.start.waiting, { names: props.starterNames.join(t.start.namesJoin) })}
          </p>
        )}
      </Section>
    );
  }

  const s = t.section;
  const { transfers } = props;
  const paying = transfers.filter((x) => isMine(x.from));
  const receiving = transfers.filter((x) => isMine(x.to));
  // SUC-82: transfers to a Name-only Member that wait for the viewer to confirm on their behalf.
  const confirming = transfers.filter((x) => x.status !== "received" && x.onBehalf?.mayConfirm && !isMine(x.from));
  const done = transfers.filter((x) => x.status === "received").length;
  const mineDone = paying.length + receiving.length > 0 && [...paying, ...receiving].every((x) => x.status === "received");

  return (
    <>
      {props.recalculatedOn ? <RecalculatedNotice on={props.recalculatedOn} className="mt-space-5" /> : null}

      {receiving.length > 0 ? (
        <Section title={s.receive}>
          <List>
            {receiving.map((x) => (
              <ListRow
                key={x.transferId}
                href={x.href}
                lead={<PartyFace party={x.from} />}
                title={format(x.to.kind === "pool" ? s.receiveIntoPool : s.receiveFrom, { name: partyName(x.from, t) })}
                sub={s.youConfirm}
                end={
                  <>
                    <Amount satang={x.satang} size="sm" />
                    <TransferStatus status={x.status} />
                  </>
                }
              />
            ))}
          </List>
          {props.shownAs ? (
            <p className="m-0 mt-3 flex items-center gap-2 text-small text-ink-muted">
              <Icon icon={Landmark} size={18} className="shrink-0" />
              <span className="min-w-0 flex-1">{format(s.shownAs, { method: props.shownAs.method })}</span>
              <Link href={props.shownAs.changeHref} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "shrink-0")}>
                {s.change}
              </Link>
            </p>
          ) : props.myPromptPaySlot ? (
            <div className="mt-4">
              <p className="m-0 mb-1 text-small text-pretty text-ink-muted">{s.addAccount}</p>
              {props.myPromptPaySlot}
            </div>
          ) : null}
        </Section>
      ) : null}

      {confirming.length > 0 ? (
        <Section title={s.waitingForYou}>
          <List>
            {confirming.map((x) => (
              <ListRow
                key={x.transferId}
                href={x.href}
                lead={<PartyFace party={x.from} />}
                title={format(t.list.from, { from: partyName(x.from, t), to: partyName(x.to, t) })}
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

      {paying.length + receiving.length + confirming.length === 0 ? <p className="m-0 mt-space-5 text-body">{s.nothing}</p> : null}
      {mineDone ? <p className="m-0 mt-3 text-body font-semibold">{s.allDone}</p> : null}

      <Section title={s.whole} link={{ href: props.listHref, label: s.seeAll }}>
        <p className="m-0 mt-1 mb-2 text-small text-ink-muted">{format(s.progress, { done, total: transfers.length })}</p>
        <ProgressBar value={transfers.length ? (done / transfers.length) * 100 : 100} label={format(s.progress, { done, total: transfers.length })} />
      </Section>
    </>
  );
}
