"use client";

// S09 Pay, when the Trip account is a bank account (SUC-86, ADR 0008): the Member's exact amount and the
// account to transfer it to, in the same sheet as the QR's. There is no QR: a bank account has none.
// Presentational: every value comes from the server, and the account is masked (ReceiverDetails asks the
// server for the whole number on the tap of "copy", and keeps nothing).
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Pill } from "@/components/tp/pill";
import { Sheet } from "@/components/tp/sheet";
import { buttonVariants } from "@/components/tp/button-variants";
import type { Satang } from "@/domain/money";
import { formatDate } from "@/domain/dates";
import { format } from "@/strings/format";
import { AccountChangedNotice, type AccountChangedNoticeProps } from "../../../../../_components/receiving-account";
import { ReceiverDetails, type ReceiverAccount, type RevealAccountAction } from "../../../../../_components/receiver-details";
import { useLocale, useText } from "@/strings/text";
import { pay as thPay } from "@/strings/th/pay";
import { slip as thSlip } from "@/strings/th/slip";

export type PayBankSheetProps = {
  satang: Satang;                    // the Member's exact amount still owed
  collectionNumber: number;
  collectionName?: string;           // a custom name from S07; leave out for the default "เก็บเงินรอบที่ {n}"
  dueDate: string;                   // "YYYY-MM-DD"
  isEarly: boolean;                  // paying a Collection that is not due yet (S09 early)
  /** The Money holder, and the Trip account masked: the bank, the last 4 digits, the shortened account name. */
  holder: { displayName: string; account: Extract<ReceiverAccount, { kind: "bank" }> };
  /** The show / copy action, bound on the server to this Collection. It runs its gate on every call. */
  revealAction: RevealAccountAction;
  slipHref: string;                  // "โอนแล้ว ส่งสลิป" → the Slip upload (SUC-12)
  closeHref: string;
  /** The Money holder changed the receiving account in the last 7 days (SUC-48): who and the day. */
  accountChanged?: AccountChangedNoticeProps;
  /** SUC-62 §4c: a new account waits its 12 hours. One line above the account, which stays this one. */
  accountChanging?: string;
};

export function PayBankSheet({ satang, collectionNumber, collectionName, dueDate, isEarly, holder, revealAction, slipHref, closeHref, accountChanged, accountChanging }: PayBankSheetProps) {
  const locale = useLocale();
  const strings = { pay: useText("pay", thPay), slip: useText("slip", thSlip) };
  const t = strings.pay;
  const router = useRouter();
  const [open, setOpen] = useState(true);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    // Replace, so Back from the Trip home does not reopen the sheet.
    if (!next) router.replace(closeHref);
  };

  const name = collectionName?.trim() || format(t.collection, { number: collectionNumber });
  const collection = `${name} · ${format(t.due, { date: formatDate(dueDate, locale) })}`;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t.title}
      footer={
        <Link href={slipHref} className={buttonVariants({ block: true })}>
          {t.sendSlip}
        </Link>
      }
    >
      {accountChanged ? <AccountChangedNotice {...accountChanged} className="mb-3" /> : null}
      <div className="grid justify-items-center pt-1 text-center">
        <p className="m-0 text-label text-ink-muted">{collection}</p>
        {isEarly ? (
          <Pill variant="sun" icon={CalendarClock} className="mt-2 h-auto min-h-7 py-1 whitespace-normal">
            {t.early}
          </Pill>
        ) : null}
        <Amount satang={satang} size="lg" className="mt-2" />
        {accountChanging ? <p className="m-0 mt-3 text-small text-pretty">{accountChanging}</p> : null}
        <p className="m-0 mt-3 max-w-full text-[16px] leading-[1.4] font-bold">{format(strings.slip.holder, { name: holder.displayName })}</p>
      </div>
      {/* No drag here, so a long press can select a number shown when the clipboard is refused. */}
      <div data-vaul-no-drag="">
        <ReceiverDetails name={holder.displayName} satang={satang} account={holder.account} revealAction={revealAction} toast="inline" className="mt-2 text-left" />
      </div>
    </Sheet>
  );
}
