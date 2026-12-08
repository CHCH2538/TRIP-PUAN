import { Landmark, RefreshCw } from "lucide-react";
import { Banner } from "@/components/tp/banner";
import { Icon } from "@/components/tp/icon";
import { List, ListRow } from "@/components/tp/list-row";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import { formatDate } from "@/domain/dates";
import { format } from "@/strings/format";
import { accountRowText } from "./receiving-method-text";
import { useLocale, useText } from "@/strings/text";
import { moneyHolder as thMoneyHolder } from "@/strings/th/money-holder";
import { receivingAccount as thReceivingAccount } from "@/strings/th/receiving-account";
import { banks as thBanks } from "@/strings/th/banks";
import { myPromptPay as thMyPromptPay } from "@/strings/th/my-promptpay";
import { createTrip as thCreateTrip } from "@/strings/th/create-trip";

export type ReceivingAccountRowProps = {
  /** The Trip account, masked. null: none yet (a Trip created with "decide later"), so the row opens the first set. */
  method: MaskedReceivingMethod | null;
  /** The Trip account's screen. Only for the current Money holder. */
  href: string;
  /** SUC-62 §4d: in place of the masked account while a new one waits ("ลงท้าย 5678 · กำลังเปลี่ยนเป็น 5432 เริ่ม …"). */
  sub?: string;
};

/**
 * The Money holder's way in to the Trip account (SUC-48, SUC-86), on Members and Trip settings. The
 * `Landmark` in a square outline is this row's mark; the Personal account's row has the person's avatar
 * (designer 12326), so the two never look alike. The sub-line says who pays into it and may wrap.
 */
export function ReceivingAccountRow({ method, href, sub }: ReceivingAccountRowProps) {
  const strings = {
    receivingAccount: useText("receivingAccount", thReceivingAccount),
    moneyHolder: useText("moneyHolder", thMoneyHolder),
    banks: useText("banks", thBanks),
    myPromptPay: useText("myPromptPay", thMyPromptPay),
    createTrip: useText("createTrip", thCreateTrip),
  };
  const t = strings.receivingAccount;
  return (
    <List>
      <ListRow
        href={href}
        lead={
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center border-2 border-ink">
            <Icon icon={Landmark} size={20} />
          </span>
        }
        title={t.row.title}
        sub={sub ?? (method ? format(t.row.sub, { account: accountRowText(method, strings) }) : strings.moneyHolder.notSet)}
        chevron
      />
    </List>
  );
}

export type AccountChangedNoticeProps = {
  holderName: string;
  /** The day the Money holder changed it, YYYY-MM-DD in Bangkok. The page shows this for 7 days only. */
  changedOn: string;
  /** The new account is a bank account: the pay sheet has no QR, so the body says "the account". */
  bank?: boolean;
  className?: string;
};

/**
 * On the pay screen (S09) and the Collection screen for 7 days after the Money holder changed the
 * receiving account. Sun, like any wait: worth noticing, nothing wrong. A polite status, never an alert.
 */
export function AccountChangedNotice({ holderName, changedOn, bank, className }: AccountChangedNoticeProps) {
  const locale = useLocale();
  const t = useText("receivingAccount", thReceivingAccount).notice;
  return (
    <Banner
      variant="info"
      icon={RefreshCw}
      title={format(t.title, { name: holderName, date: formatDate(changedOn, locale) })}
      body={bank ? t.bodyBank : t.body}
      className={className}
    />
  );
}
