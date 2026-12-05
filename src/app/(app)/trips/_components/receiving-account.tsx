import { RefreshCw, Wallet } from "lucide-react";
import { Banner, Icon, List, ListRow } from "@/components/tp";
import type { MaskedPromptPayId, PromptPayId } from "@/domain/promptpay-id";
import { formatDate } from "@/domain/dates";
import { format } from "@/strings/format";
import { useLocale, useStrings } from "@/strings/use-strings";

export type ReceivingAccountRowProps = {
  kind: PromptPayId["kind"];
  masked: MaskedPromptPayId;
  /** The change screen. Only for the current Money holder. */
  href: string;
  /** SUC-62 §4d: in place of the masked account while a new one waits ("ลงท้าย 5678 · กำลังเปลี่ยนเป็น 5432 เริ่ม …"). */
  sub?: string;
};

/** The Money holder's way in to change the receiving account (SUC-48), on their Members sheet or Trip settings. */
export function ReceivingAccountRow({ kind, masked, href, sub }: ReceivingAccountRowProps) {
  const t = useStrings().receivingAccount;
  return (
    <List>
      <ListRow
        href={href}
        lead={
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-ink">
            <Icon icon={Wallet} size={20} />
          </span>
        }
        title={t.row.title}
        sub={sub ?? format(t.row.sub, { kind: t.kind[kind], masked })}
        chevron
      />
    </List>
  );
}

export type AccountChangedNoticeProps = {
  holderName: string;
  /** The day the Money holder changed it, YYYY-MM-DD in Bangkok. The page shows this for 7 days only. */
  changedOn: string;
  className?: string;
};

/**
 * On the pay screen (S09) and the Collection screen for 7 days after the Money holder changed the
 * receiving account. Sun, like any wait: worth noticing, nothing wrong. A polite status, never an alert.
 */
export function AccountChangedNotice({ holderName, changedOn, className }: AccountChangedNoticeProps) {
  const locale = useLocale();
  const t = useStrings().receivingAccount.notice;
  return (
    <Banner
      variant="info"
      icon={RefreshCw}
      title={format(t.title, { name: holderName, date: formatDate(changedOn, locale) })}
      body={t.body}
      className={className}
    />
  );
}
