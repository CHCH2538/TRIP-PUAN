"use client";

// S09 Pay: the Member's exact amount as a PromptPay QR, in a sheet over the Trip home (SUC-11).
// Presentational: the server makes the QR SVG and passes every value in.
import { useActionState, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarClock, Download, Pencil, TriangleAlert } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { AmountField } from "@/components/tp/amount-field";
import { Button } from "@/components/tp/button";
import { Icon } from "@/components/tp/icon";
import { Pill } from "@/components/tp/pill";
import { PromptPayQR } from "@/components/tp/promptpay-qr";
import { Sheet } from "@/components/tp/sheet";
import { Toast } from "@/components/tp/toast";
import { buttonVariants } from "@/components/tp/button-variants";
import { bahtParts, formatBaht, type Satang } from "@/domain/money";
import { parsePartAmount } from "@/domain/part-pay";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { formatDate } from "@/domain/dates";
import { saveQrImage } from "./save-qr";
import { AccountChangedNotice, type AccountChangedNoticeProps } from "../../../../../_components/receiving-account";
import type { PartPayQrState } from "../../../actions";
import { useLocale, useText } from "@/strings/text";
import { errors as thErrors } from "@/strings/th/errors";
import { limits as thLimits } from "@/strings/th/limits";
import { pay as thPay } from "@/strings/th/pay";

/** SUC-105: "ทำ QR ใหม่", a useActionState action bound on the server to this Trip and Collection. */
export type PartPayQrAction = (state: PartPayQrState | null, formData: FormData) => Promise<PartPayQrState>;

/** What the sheet holds after a tap: the server's answer, or the one the browser gives faster ("over", or the whole amount). */
type PartState = PartPayQrState | { ok: false; text: string; error: "over" };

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
  /** SUC-105: makes a QR for part of the amount. Left out: no "เปลี่ยนจำนวน", the sheet is as it was. */
  partPayAction?: PartPayQrAction;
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
  partPayAction,
}: PaySheetProps) {
  const locale = useLocale();
  const strings = { pay: useText("pay", thPay), limits: useText("limits", thLimits), errors: useText("errors", thErrors) };
  const t = strings.pay;
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  // SUC-105. The chosen amount lives here only: not in the URL, not in history, so closing the sheet or
  // reloading is the full amount again. The browser answers an empty, wrong, too-small or too-big amount
  // and the whole amount itself; the server checks everything again and makes every other QR.
  const owedText = bahtParts(satang).digits;
  const [amountText, setAmountText] = useState(owedText);
  const [part, makePartQr, making] = useActionState<PartState | null, FormData>(async (_previous, formData) => {
    const typed = String(formData.get("amount") ?? "");
    const checked = parsePartAmount(typed);
    if (!checked.ok) return { ok: false, text: typed, error: checked.error };
    if (checked.satang > satang) return { ok: false, text: typed, error: "over" };
    if (checked.satang === satang) return { ok: true, text: typed, svg: qrSvg, satang, owedSatang: satang };
    const answer = await partPayAction!(null, formData);
    // What is owed changed (or the gate says no): read the page again, so the sheet shows what is owed now.
    if (!answer.ok && answer.error === "owed_changed") router.refresh();
    return answer;
  }, null);
  // Editing (B) from the tap on "เปลี่ยนจำนวน" until a QR is made; an error keeps it. `from` is the answer
  // held at that tap, so any later answer that made a QR ends it. "จ่ายเต็ม" (A) sets aside the answer held then.
  const [editFrom, setEditFrom] = useState<{ answer: PartState | null } | null>(null);
  const [setAside, setSetAside] = useState<PartState | null>(null);
  const editing = editFrom !== null && (editFrom.answer === part || part?.ok === false);
  const partQr = !editing && part?.ok && part !== setAside && part.satang !== satang ? part : null;
  const shownQr = partQr?.svg ?? qrSvg;
  const shownSatang = partQr?.satang ?? satang;
  const payFull = () => {
    setEditFrom(null);
    setSetAside(part);
    setAmountText(owedText);
  };
  // The line on the field: the browser's own words, or the server's. Nothing shows in A or C.
  const amountErrors = t.amountErrors;
  const amountError =
    editing && part?.ok === false
      ? part.error === "over"
        ? format(amountErrors.over, { owed: formatBaht(satang) })
        : part.error === "rate_limited"
          ? strings.limits.tryLater
          : part.error === "failed"
            ? strings.errors.failed.title
            : part.error === "owed_changed"
              ? format(amountErrors.owedChanged, { owed: formatBaht(part.owedSatang ?? satang) })
              : part.error === "not_number"
                ? amountErrors.notNumber
                : part.error === "too_small"
                  ? amountErrors.tooSmall
                  : amountErrors.empty
      : undefined;

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    // Replace, so Back from the Trip home does not reopen the sheet.
    if (!next) router.replace(closeHref);
  };

  const saveQr = async () => {
    setSaving(true);
    setNotice(null);
    try {
      // A part QR's file name carries its amount; the full amount keeps its name.
      const amountInName = partQr ? `-${bahtParts(partQr.satang).digits.replaceAll(",", "")}` : "";
      const result = await saveQrImage(shownQr, `trip-puan-qr-${collectionNumber}${amountInName}.png`);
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
        <Button variant="secondary" icon={Download} busy={saving} busyLabel={t.saving} disabled={editing} onClick={saveQr} className="px-3.5">
          {t.saveQr}
        </Button>
        {/* No QR while an amount is being typed, so no "I paid" either. */}
        {editing ? (
          <Button block disabled className="px-3.5">
            {t.sendSlip}
          </Button>
        ) : (
          <Link href={slipHref} className={cn(buttonVariants({ block: true }), "px-3.5 text-center")}>
            {t.sendSlip}
          </Link>
        )}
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
        {editing ? (
          <form action={makePartQr} className="mt-3 grid w-full gap-3 text-left">
            <AmountField
              name="amount"
              label={t.amountLabel}
              help={format(t.amountHelp, { owed: formatBaht(satang) })}
              error={amountError}
              value={amountText}
              onValueChange={setAmountText}
              className="mt-0"
              autoFocus
            />
            <div className="flex flex-wrap gap-3">
              <Button type="submit" busy={making} className="min-w-0 flex-1 whitespace-nowrap">
                {t.makeQr}
              </Button>
              <Button variant="secondary" onClick={payFull} className="shrink-0 whitespace-nowrap px-4">
                {format(t.payFull, { owed: formatBaht(satang) })}
              </Button>
            </div>
          </form>
        ) : (
          <>
            {partQr ? (
              <Pill variant="sun" className="mt-2">
                {t.partPill}
              </Pill>
            ) : null}
            <Amount satang={shownSatang} size="lg" className="mt-2" />
            {partQr ? (
              <p className="m-0 mt-1 text-small text-ink-muted">
                {format(t.partLine, { owed: formatBaht(satang), left: formatBaht(satang - partQr.satang) })}
              </p>
            ) : null}
            {partPayAction ? (
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEditFrom({ answer: part })}>
                  {t.changeAmount}
                </Button>
                {partQr ? (
                  <Button variant="secondary" size="sm" onClick={payFull}>
                    {format(t.payFull, { owed: formatBaht(satang) })}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </>
        )}
        {/* No drag here, so a long press reaches the <img> and the browser offers to save it (LINE without share or download). */}
        {accountChanging ? <p className="m-0 mt-3 text-small text-pretty">{accountChanging}</p> : null}
        <div data-vaul-no-drag="" className="mt-3.5 grid justify-items-center">
          {editing ? (
            // Where the QR will show: nothing to scan, so nothing to save either.
            <p className="m-0 grid size-[200px] place-items-center border-2 border-dashed border-ink-muted p-4 text-small text-ink-muted text-pretty">
              {t.qrPlaceholder}
            </p>
          ) : (
            <>
              <PromptPayQR svg={shownQr} label={format(t.qrLabel, { amount: formatBaht(shownSatang), name: holder.displayName })} />
              <p className="m-0 mt-2 text-small text-ink-muted">{t.longPressSave}</p>
            </>
          )}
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
