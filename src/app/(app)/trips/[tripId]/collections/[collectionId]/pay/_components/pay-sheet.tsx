"use client";

// S09 Pay: the Member's exact amount as a PromptPay QR, in a sheet over the Trip home (SUC-11).
// Presentational: the server makes the QR SVG and passes every value in.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarClock, Download, TriangleAlert } from "lucide-react";
import { Amount, Button, Icon, Pill, PromptPayQR, Sheet, Toast, buttonVariants } from "@/components/tp";
import { formatBaht, type Satang } from "@/domain/money";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { formatDate } from "@/domain/dates";
import { saveQrImage } from "./save-qr";
import { AccountChangedNotice, type AccountChangedNoticeProps } from "../../../../../_components/receiving-account";
import { useLocale, useStrings } from "@/strings/client";

export type PaySheetProps = {
  qrSvg: string;                     // made by the server (EMVCo payload with the exact amount); shown by <PromptPayQR>
  satang: Satang;                    // the Member's exact amount in the QR
  collectionNumber: number;
  collectionName?: string;           // a custom name from S07; leave out for the default "เก็บเงินรอบที่ {n}"
  dueDate: string;                   // "YYYY-MM-DD"
  isEarly: boolean;                  // paying a Collection that is not due yet (S09 early)
  holder: { displayName: string; maskedPromptPayId: MaskedPromptPayId };  // "xxx-xxx-4821" or "x-xxxx-xxxx0-70-8"; never the full ID (maskPromptPayId)
  slipHref: string;                  // "โอนแล้ว ส่งสลิป" → the Slip upload (SUC-12)
  closeHref: string;
  /** The Money holder changed the receiving account in the last 7 days (SUC-48): who and the day. */
  accountChanged?: AccountChangedNoticeProps;
  /** SUC-62 §4c: a new account waits its 12 hours. One line above the QR, which stays this account's. */
  accountChanging?: string;
};

type Notice = { ok: boolean; message: string };

export function PaySheet({
  qrSvg,
  satang,
  collectionNumber,
  collectionName,
  dueDate,
  isEarly,
  holder,
  slipHref,
  closeHref,
  accountChanged,
  accountChanging,
}: PaySheetProps) {
  const locale = useLocale();
  const t = useStrings().pay;
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    // Replace, so Back from the Trip home does not reopen the sheet.
    if (!next) router.replace(closeHref);
  };

  const saveQr = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const result = await saveQrImage(qrSvg, `trip-puan-qr-${collectionNumber}.png`);
      if (result !== "cancelled") setNotice({ ok: true, message: t.saved });
    } catch {
      setNotice({ ok: false, message: t.saveFailed });
    } finally {
      setSaving(false);
    }
  };

  const name = collectionName?.trim() || format(t.collection, { number: collectionNumber });
  const collection = `${name} · ${format(t.due, { date: formatDate(dueDate, locale) })}`;
  const steps = [t.stepScan, t.stepTransfer, t.stepSlip];

  const footer = (
    <div className="relative">
      {/* Inside the sheet, so the modal does not hide it from screen readers. Floats above the buttons. */}
      <Toast
        message={notice?.message}
        icon={notice && !notice.ok ? TriangleAlert : undefined}
        duration={6000}
        onDismiss={() => setNotice(null)}
        atBottom={false}
        className="absolute inset-x-0 bottom-full mb-3 px-0"
      />
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <Button variant="secondary" icon={Download} busy={saving} busyLabel={t.saving} onClick={saveQr} className="px-3.5">
          {t.saveQr}
        </Button>
        <Link href={slipHref} className={cn(buttonVariants({ block: true }), "px-3.5 text-center")}>
          {t.sendSlip}
        </Link>
      </div>
    </div>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t.title} footer={footer}>
      {accountChanged ? <AccountChangedNotice {...accountChanged} className="mb-3" /> : null}
      <div className="grid justify-items-center pt-1 text-center">
        <p className="m-0 text-label text-ink-muted">{collection}</p>
        {isEarly ? (
          <Pill variant="sun" icon={CalendarClock} className="mt-2 h-auto min-h-7 py-1 whitespace-normal">
            {t.early}
          </Pill>
        ) : null}
        <Amount satang={satang} size="lg" className="mt-2" />
        {/* No drag here, so a long press reaches the <img> and the browser offers to save it (LINE without share or download). */}
        {accountChanging ? <p className="m-0 mt-3 text-small text-pretty">{accountChanging}</p> : null}
        <div data-vaul-no-drag="" className="mt-3.5 grid justify-items-center">
          <PromptPayQR svg={qrSvg} label={format(t.qrLabel, { amount: formatBaht(satang), name: holder.displayName })} />
          <p className="m-0 mt-2 text-small text-ink-muted">{t.longPressSave}</p>
        </div>
        <p className="m-0 mt-3 max-w-full">
          <b className="block text-[16px] leading-[1.4] font-bold">{format(t.payTo, { name: holder.displayName })}</b>
          <span className="text-small text-ink-muted">
            {/* Read as "พร้อมเพย์ลงท้าย 4821", not letter by letter (B-13). */}
            <span aria-hidden="true" className="whitespace-nowrap tabular-nums">
              {holder.maskedPromptPayId}
            </span>
            <span className="sr-only">
              {format(t.promptPayEnds, { digits: holder.maskedPromptPayId.replace(/\D/g, "").slice(-4) })}
            </span>{" "}
            · {t.amountInQr}
          </span>
        </p>
        <ol
          aria-label={t.stepsLabel}
          className="m-0 mt-3.5 flex list-none flex-wrap items-center justify-center gap-x-2 gap-y-1 p-0 text-label"
        >
          {steps.map((step, i) => (
            <li key={step} className="inline-flex items-center gap-1.5">
              {i > 0 ? <Icon icon={ArrowRight} size={16} className="mr-0.5 text-ink-muted" /> : null}
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-[22px] place-items-center bg-ink font-display text-[12px] leading-none font-extrabold text-surface",
                  i === 1 && "rounded-full",
                )}
              >
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </div>
    </Sheet>
  );
}
