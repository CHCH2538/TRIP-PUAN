// A server component (client leaves only: Avatar). Presentational only: the Members page passes the rows.
import { TriangleAlert } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { Pill } from "@/components/tp/pill";
import type { Satang } from "@/domain/money";
import { format, getStrings } from "@/strings";
import { LeftPill } from "../../../_components/left-pill";
import { balanceWord } from "../../balance/[memberId]/_components/balance-word";
import { useStrings } from "@/strings/use-strings";

export type BalanceSummaryRow = {
  memberId: string;
  displayName: string;
  isViewer: boolean;
  /**
   * Roles as MemberView has them. One Member can be both (GLOSSARY Money holder: "may be the same
   * person as the Trip creator"), so these are flags rather than one `role`.
   */
  isCreator?: boolean;
  /** The filled "คนถือเงิน" pill. */
  isMoneyHolder?: boolean;
  /** The Trip creator asked this Member to become Money holder: "รอตอบรับเป็นคนถือเงิน". */
  isPendingMoneyHolder?: boolean;
  /** The dashed "ยังไม่มี LINE" pill. */
  isNameOnly: boolean;
  /** "ออกจากทริปแล้ว"; the Balance still shows (GLOSSARY Left member). */
  isLeft?: boolean;
  /** null: nothing recorded for this Member yet ("ยังไม่มีรายการเงิน" instead of a figure). */
  balanceSatang: Satang | null;
  /**
   * As HomeBalance.hasShares: false until anything besides payments in is recorded for this Member (a
   * share of any cost, or an Advance or Side expense they paid). Until then a Balance is only what they
   * paid in, shown with no sign and no word, so it never reads as "ได้คืน".
   */
  hasShares: boolean;
  /** Their Balance breakdown: /trips/[tripId]/balance/[memberId]. */
  href: string;
};

export type BalanceSummaryProps = {
  /** Trip order. */
  rows: BalanceSummaryRow[];
  /** "เงินในกองกลาง ฿X". With the rows, it explains the zero sum. */
  poolSatang: Satang;
  /** More than 0: the Pool line reads "เงินกองกลางขาด ฿X" instead. */
  shortfallSatang: Satang;
  /** Trip creator view: rows open the member sheet instead of the breakdown. */
  rowAction?: (memberId: string) => string;
  /** SUC-113: a no-pool Trip: its own help line, and no Pool wallet line. */
  isNoPool?: boolean;
};

const hasRole = (row: BalanceSummaryRow) =>
  Boolean(row.isMoneyHolder || row.isPendingMoneyHolder || row.isCreator || row.isNameOnly || row.isLeft);

function Roles({ row }: { row: BalanceSummaryRow }) {
  const t = useStrings().members.list;
  const pills = [
    row.isMoneyHolder ? (
      <Pill key="holder" variant="paid" icon={null} wrap>
        {t.moneyHolder}
      </Pill>
    ) : null,
    row.isPendingMoneyHolder ? (
      // Always two short lines: one line never fits beside the end of the row at phone width.
      <Pill key="pending" variant="wait" wrap className="max-w-[8.5rem]">
        {t.pendingHolder}
      </Pill>
    ) : null,
    row.isCreator ? (
      <Pill key="creator" icon={null} wrap>
        {t.creator}
      </Pill>
    ) : null,
    row.isNameOnly ? (
      <Pill key="name-only" variant="unpaid" icon={null} wrap>
        {t.nameOnly}
      </Pill>
    ) : null,
    row.isLeft ? <LeftPill key="left" /> : null,
  ];
  return <span className="mt-1 flex flex-wrap gap-1.5 text-ink">{pills}</span>;
}

/** Paid in, nothing shared yet: the amount alone, as the home row shows it. */
const isPaidOnly = (row: BalanceSummaryRow) => row.balanceSatang !== null && !row.hasShares && row.balanceSatang >= 0;

/**
 * The end of a row: the signed Balance and its word; the plain amount when nothing is shared yet; or
 * "ยังไม่มีรายการเงิน" when nothing is recorded.
 */
function BalanceEnd({ row }: { row: BalanceSummaryRow }) {
  const t = useStrings().balance;
  const satang = row.balanceSatang;
  if (satang === null) return <span className="max-w-[9em] text-small text-ink-muted">{t.summary.nothingRecorded}</span>;
  if (isPaidOnly(row)) return <Amount satang={satang} size="sm" />;
  return (
    <>
      <Amount satang={satang} size="sm" plus />
      <span className="text-[13px] leading-[1.2] font-semibold">{t.word[balanceWord(satang)]}</span>
    </>
  );
}

/**
 * The help line. Before any expense is shared to anyone, every figure is money paid in, so it says
 * that instead of the formula. When some rows have shares and some don't, it adds what an amount
 * with no sign means.
 */
function helpLine(rows: BalanceSummaryRow[], s: ReturnType<typeof getStrings>["balance"]["summary"]): string {
  const recorded = rows.filter((row) => row.balanceSatang !== null);
  if (recorded.length > 0 && recorded.every(isPaidOnly)) return s.helpNoShares;
  return recorded.some(isPaidOnly) ? `${s.help} ${s.helpPaidOnly}` : s.help;
}

/**
 * S16 with Balances: every Member sees every Member's Balance, in Trip order. A sign plus a word on
 * each row (never colour alone), except money paid in before anything is shared; roles are pills, the Money holder's filled. The Pool line under the
 * list closes the sum: every Balance added up equals what the Pool wallet holds (or minus what it is
 * short). Balances stay in the app: no share button here.
 */
export function BalanceSummary({ rows, poolSatang, shortfallSatang, rowAction, isNoPool = false }: BalanceSummaryProps) {
  const t = useStrings();
  const s = t.balance.summary;
  const short = shortfallSatang > 0;
  return (
    <div>
      <p className="m-0 mb-1.5 text-small text-ink-muted">{isNoPool ? t.noPool.balance.help : helpLine(rows, s)}</p>
      <List>
        {rows.map((row) => (
          <ListRow
            key={row.memberId}
            href={rowAction ? rowAction(row.memberId) : row.href}
            chevron
            lead={<Avatar name={row.displayName} still />}
            title={row.isViewer ? format(t.members.list.me, { name: row.displayName }) : row.displayName}
            sub={hasRole(row) ? <Roles row={row} /> : undefined}
            end={<BalanceEnd row={row} />}
          />
        ))}
      </List>
      {isNoPool ? null : (
        <div className="mt-4 flex items-center gap-3 border-t-2 border-ink pt-3">
          <p className="m-0 min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-[15px] leading-[1.35] font-bold">
              {short ? <Icon icon={TriangleAlert} size={16} strokeWidth={2.5} /> : null}
              {short ? s.shortfall : s.pool}
            </span>
            <span className="block text-small text-ink-muted">{short ? s.shortfallSub : s.poolSub}</span>
          </p>
          <Amount satang={short ? shortfallSatang : poolSatang} size="sm" className="shrink-0" />
        </div>
      )}
    </div>
  );
}
