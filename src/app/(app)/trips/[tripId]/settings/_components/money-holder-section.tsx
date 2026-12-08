import { Landmark, Lock } from "lucide-react";
import { Avatar, type AvatarHead } from "@/components/tp/avatar";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import { Section } from "@/components/tp/section";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import { formatDate } from "@/domain/dates";
import { format } from "@/strings";
import { useLocale, useStrings } from "@/strings/use-strings";
import { ReceivingAccountRow } from "../../../_components/receiving-account";
import { accountRowText } from "../../../_components/receiving-method-text";

export type MoneyHolderSectionProps = {
  /** The Trip's Money holder. `isMe` when the viewer is that Member (adds "(ฉัน)"). */
  holder: { name: string; isMe: boolean; head?: AvatarHead };
  /**
   * The day the first Payment was confirmed, YYYY-MM-DD in Bangkok: from then on nobody can change who
   * the Money holder is. Leave out while it can still change.
   */
  lockedOn?: string;
  /** The Trip account, masked. `null` while none is set yet. */
  account: MaskedReceivingMethod | null;
  /**
   * The existing change flow (SUC-48), e.g. `/trips/{id}/promptpay?from=settings`. Pass it only when the
   * viewer IS the Money holder: without it the account row has no link and says who can change it.
   */
  changeHref?: string;
  /** A Closed Trip is read-only (SUC-28): no change link, and no "only {name} can change it" line. */
  closed?: boolean;
  /** The Members screen (S16), where the Trip creator changes who holds the money until it locks. */
  membersHref: string;
};

/** Same tile as ReceivingAccountRow, for the account row that doesn't link anywhere. */
function WalletTile() {
  return (
    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center border-2 border-ink">
      <Icon icon={Landmark} size={20} />
    </span>
  );
}

/**
 * Trip settings (S17), above "เก็บหรือลบทริป" (SUC-43): who holds the money and the account Payments go
 * into. Who: links to the Members screen until the first Payment is confirmed, then shows the day it
 * locked. Account: only the Money holder gets a way into the change flow; anyone else (the Trip
 * creator, when someone else holds the money) is told who can change it. No second change flow here.
 */
export function MoneyHolderSection({ holder, lockedOn, account: method, changeHref, closed = false, membersHref }: MoneyHolderSectionProps) {
  const locale = useLocale();
  const strings = useStrings();
  const t = strings.moneyHolder;
  const receiving = strings.receivingAccount;
  const name = holder.isMe ? format(strings.members.list.me, { name: holder.name }) : holder.name;
  const accountSub = method ? format(receiving.row.sub, { account: accountRowText(method, strings) }) : t.notSet;

  return (
    <Section title={t.title}>
      <List>
        <ListRow
          // size-10: the same 40px as the wallet tile below, so both titles start on one line.
          lead={<Avatar name={holder.name} head={holder.head} className="size-10" />}
          title={name}
          sub={
            lockedOn ? (
              <span className="inline-flex items-center gap-1">
                <Icon icon={Lock} size={14} />
                {format(t.locked, { date: formatDate(lockedOn, locale) })}
              </span>
            ) : (
              t.changeInMembers
            )
          }
          href={lockedOn ? undefined : membersHref}
          chevron={!lockedOn}
        />
      </List>
      {changeHref ? (
        <ReceivingAccountRow method={method} href={changeHref} />
      ) : (
        <List>
          <ListRow
            lead={<WalletTile />}
            title={receiving.row.title}
            sub={accountSub}
          />
        </List>
      )}
      {changeHref || closed ? null : (
        <p className="m-0 mt-2 max-w-[36ch] text-small text-pretty text-ink-muted">
          {format(t.onlyHolder, { name: holder.name })}
        </p>
      )}
    </Section>
  );
}
