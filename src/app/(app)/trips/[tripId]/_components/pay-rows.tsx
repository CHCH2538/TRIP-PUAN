import type { ReactNode } from "react";
import { Wallet, X } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import { formatDate } from "@/domain/dates";
import { format } from "@/strings";
import { useLocale, useStrings } from "@/strings/use-strings";
import { leftPayNote } from "../../_components/left-pill";
import { actorName, PartyFace, partyName, TransferStatus } from "../settlement/_components/settlement-parts";
import { confirmerName } from "../settlement/_components/types";
import { fromPayHref, type CollectionPayRow, type PayRow } from "./pay-items";

/** Who a row pays, for "จ่ายให้{name}": the Money holder for a Collection, the person for a Side payment or transfer. */
export function payRowName(row: PayRow, moneyHolderName: string, poolName: string): string {
  if (row.kind === "collection") return moneyHolderName;
  if (row.kind === "side") return row.payee.displayName;
  return row.transfer.to.kind === "member" ? row.transfer.to.displayName : poolName;
}

/** The Collection's lead: a square tomato icon (as RowIcon, in the Collection's own colour). */
function CollectionLead() {
  return (
    <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center bg-tomato text-on-tomato">
      <Icon icon={Wallet} />
    </span>
  );
}

/** `end` replaces the amount (and its pill): the pay screen's later Collections end with their own button. */
export function CollectionPayItem({ row, moneyHolderName, href, end }: { row: CollectionPayRow; moneyHolderName: string; href?: string; end?: ReactNode }) {
  const strings = useStrings();
  const locale = useLocale();
  const c = row.collection;
  const pill = strings.tripHome.collections.pill;
  return (
    <ListRow
      href={href}
      lead={<CollectionLead />}
      title={c.name}
      // The date stays on one line: "ภายใน 1 มี.ค." must not break between the day and the month.
      sub={format(strings.payScreen.row.collectionSub, { holder: moneyHolderName, date: formatDate(c.dueDate, locale).replace(/ /g, "\u00a0") })}
      end={
        end ?? (row.state === "waiting" ? (
          <Pill variant="wait">{pill.waiting}</Pill>
        ) : (
          <>
            <Amount satang={row.satang} size="sm" />
            {row.state === "rejected" ? (
              <Pill variant="alert" icon={X}>
                {pill.rejected}
              </Pill>
            ) : null}
          </>
        ))
      }
    />
  );
}

/**
 * The rows of what I owe now (the pay box and the pay screen): a Collection, Side payments by person,
 * waiting rows. `fromPay`: the links carry `?from=pay`, so each flow's back link returns to the pay screen.
 */
export function PayRowList({ rows, moneyHolderName, fromPay = false, viewOnly = false }: { rows: PayRow[]; moneyHolderName: string; fromPay?: boolean; viewOnly?: boolean }) {
  const strings = useStrings();
  const t = strings.payScreen.row;
  const hrefOf = (row: PayRow) => (row.href && !viewOnly ? (fromPay ? fromPayHref(row.href) : row.href) : undefined);
  const note = viewOnly && rows.some((r) => r.kind === "collection") ? leftPayNote(moneyHolderName, strings.leftMember) : null;
  return (
    <>
      <List>
        {rows.map((row) => {
          if (row.kind === "collection") return <CollectionPayItem key={`collection:${row.id}`} row={row} moneyHolderName={moneyHolderName} href={hrefOf(row)} />;
          if (row.kind === "side") {
            const name = row.payee.displayName;
            return (
              <ListRow
                key={`side:${row.id}`}
                href={hrefOf(row)}
                lead={<Avatar name={name} />}
                title={format(t.sideTitle, { name })}
                sub={format(t.sideSub, { n: row.count, name })}
                end={<Amount satang={row.satang} size="sm" />}
              />
            );
          }
          const x = row.transfer;
          const s = strings.settlement;
          return (
            <ListRow
              key={`transfer:${row.id}`}
              href={hrefOf(row)}
              lead={<PartyFace party={x.to} />}
              title={partyName(x.to, s)}
              sub={
                row.state === "sent"
                  ? format(s.section.waitingLine, { name: actorName(x.to) })
                  : format(t.transferSub, { name: x.onBehalf ? confirmerName(x, s) : actorName(x.to) })
              }
              end={
                <>
                  <Amount satang={row.satang} size="sm" />
                  {row.state === "sent" ? <TransferStatus status="sent" /> : null}
                </>
              }
            />
          );
        })}
      </List>
      {note ? (
        <p className="m-0 mt-3 inline-flex items-start gap-1.5 text-[13px] leading-[1.3] font-medium text-ink-muted">
          <Icon icon={Wallet} size={16} className="mt-px shrink-0" />
          <span>{note}</span>
        </p>
      ) : null}
    </>
  );
}
