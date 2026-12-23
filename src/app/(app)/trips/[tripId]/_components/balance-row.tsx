import { Amount } from "@/components/tp/amount";
import { Avatar } from "@/components/tp/avatar";
import { List, ListRow } from "@/components/tp/list-row";
import type { HomeBalance } from "./types";
import { useStrings } from "@/strings/use-strings";

export type BalanceRowProps = {
  balance: HomeBalance;
  /** The viewer's name, for their blobatar. */
  displayName: string;
  /** The viewer's own Balance breakdown (SUC-24). */
  href: string;
  /** SUC-113: nothing is paid in on a no-pool Trip. */
  isNoPool?: boolean;
};

/**
 * "ยอดของฉัน": my Balance as one row under the hero. The sign always comes with a word
 * ("ได้คืน", "ต้องจ่าย"), never colour alone. Before any expense is shared it is just what I paid in,
 * shown without a sign so it does not read as a refund.
 */
export function BalanceRow({ balance, displayName, href, isNoPool }: BalanceRowProps) {
  const strings = useStrings();
  const t = strings.tripHome.balance;
  const np = strings.noPool.balance;
  const word = balance.satang > 0 ? t.owed : balance.satang < 0 ? t.owes : t.even;
  return (
    <List className="mt-space-4">
      <ListRow
        href={href}
        chevron
        lead={<Avatar name={displayName} />}
        title={t.title}
        sub={isNoPool ? (balance.hasShares ? np.rowSub : np.empty) : balance.hasShares ? t.sub : t.subNoShares}
        end={
          balance.hasShares ? (
            <>
              <Amount satang={balance.satang} size="sm" plus />
              <span className="text-[13px] leading-[1.2] font-semibold">{word}</span>
            </>
          ) : (
            <Amount satang={balance.satang} size="sm" />
          )
        }
      />
    </List>
  );
}
