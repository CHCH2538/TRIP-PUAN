"use client";

import { useCallback, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Download, MessageCircleQuestion, QrCode, TriangleAlert } from "lucide-react";
import { Button } from "@/components/tp/button";
import { Icon } from "@/components/tp/icon";
import { Sheet } from "@/components/tp/sheet";
import { Toast } from "@/components/tp/toast";
import { buttonVariants } from "@/components/tp/button-variants";
import type { BankCode } from "@/domain/bank-account";
import { bahtForPaste, bahtParts, formatBaht, type Satang } from "@/domain/money";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import { format } from "@/strings/format";
import { saveQrImage } from "../[tripId]/collections/[collectionId]/pay/_components/save-qr";
import { useText } from "@/strings/text";
import { banks as thBanks } from "@/strings/th/banks";
import { limits as thLimits } from "@/strings/th/limits";
import { pay as thPay } from "@/strings/th/pay";
import { receiverDetails as thReceiverDetails } from "@/strings/th/receiver-details";

/**
 * A receiver's Receiving method as a page may carry it (ADR 0008 §7.1): the last 4 digits, and for a bank
 * account the bank and the shortened account name. Made on the server from the masked forms only.
 */
export type ReceiverAccount = { kind: "promptpay"; last4: string } | { kind: "bank"; bankCode: BankCode; last4: string; shortName: string };

/** What the show / copy action answers with: the whole number, and a bank account's whole name. */
export type RevealedAccount = { kind: "promptpay"; number: string } | { kind: "bank"; number: string; name: string };

/** The show / copy action, bound on the server to one receiver. It runs its gate on every call. */
export type RevealAccountAction = () => Promise<ActionResult<RevealedAccount>>;

/**
 * Fetches one transfer's pay QR as a picture, on the tap of "บันทึก QR": bound on the server to that
 * transfer. It reads through the same gate as the transfer's own sheet, on every call.
 */
export type LoadQrAction = () => Promise<ActionResult<{ svg: string }>>;

/** Where the toasts go: clear of the Trip's TabBar (Trip home), or in place (inside a sheet). */
type ToastPlace = "tabBar" | "inline";

type Notice = { ok: boolean; message: string };

function NoticeToast({ notice, onDismiss, place }: { notice: Notice | null; onDismiss: () => void; place: ToastPlace }) {
  return (
    <Toast
      message={notice?.message}
      icon={notice && !notice.ok ? TriangleAlert : undefined}
      duration={notice && !notice.ok ? 6000 : 3000}
      onDismiss={onDismiss}
      {...(place === "tabBar" ? { aboveTabBar: true } : { atBottom: false, className: "mt-2 px-0" })}
    />
  );
}

/**
 * "บันทึก QR": saves the PromptPay QR as a picture, through the share sheet where a download does
 * nothing (inside LINE). The same helper as the Collection's pay sheet.
 *
 * `svg`: the picture, where the page already shows the QR (the transfer's own sheet); or the action that
 * fetches it on the tap, where the page carries none (a card on the Trip home: a QR holds the whole
 * PromptPay ID, so only the transfer a payer opens has one in its page). The fetched picture is used
 * for that one save and not kept: every tap asks the server again.
 */
export function SaveQrButton({ svg, fileName, toast = "tabBar", className }: { svg: string | LoadQrAction; fileName: string; toast?: ToastPlace; className?: string }) {
  const strings = {
    pay: useText("pay", thPay),
    limits: useText("limits", thLimits),
    receiverDetails: useText("receiverDetails", thReceiverDetails),
    banks: useText("banks", thBanks),
  };
  const t = strings.pay;
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const hide = useCallback(() => setNotice(null), []);
  // Where the picture is fetched, the page shows no QR to screenshot: that line names the QR's link.
  const failed = typeof svg === "string" ? t.saveFailed : t.saveFailedOnCard;
  const save = async () => {
    setSaving(true);
    setNotice(null);
    try {
      let picture: string;
      if (typeof svg === "string") {
        picture = svg;
      } else {
        const answer = await svg();
        if (!answer.ok) {
          // Refused: the transfer this card shows may be gone, so it says so and reads the page again.
          const refused = answer.error === "forbidden";
          setNotice({ ok: false, message: answer.error === "rate_limited" ? strings.limits.tryLater : refused ? t.saveRefusedOnCard : failed });
          if (refused) router.refresh();
          return;
        }
        picture = answer.data.svg;
      }
      const result = await saveQrImage(picture, fileName);
      if (result !== "cancelled") setNotice({ ok: true, message: t.saved });
    } catch {
      setNotice({ ok: false, message: failed });
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <Button variant="secondary" size="sm" icon={Download} busy={saving} busyLabel={t.saving} onClick={save} className={className}>
        {t.saveQr}
      </Button>
      <NoticeToast notice={notice} onDismiss={hide} place={toast} />
    </>
  );
}

/**
 * Plain text to the clipboard. The promise goes in unresolved, so the browser keeps the tap's permission
 * while the server answers (Safari refuses a write that starts after an await). Throws when it can't.
 */
async function writeClipboard(text: Promise<string>): Promise<void> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((value) => new Blob([value], { type: "text/plain" })) })]);
    return;
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(await text);
    return;
  }
  throw new Error("no_clipboard");
}

function Line({ label, value, mono = true, action }: { label: string; value: ReactNode; mono?: boolean; action?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-3 border-t border-line py-1 first:border-t-0">
      <dt className="w-[68px] shrink-0 text-small text-ink-muted">{label}</dt>
      <dd className={cn("m-0 min-w-0 flex-1 text-body font-semibold", mono && "font-mono whitespace-nowrap")}>{value}</dd>
      {action}
    </div>
  );
}

export type ReceiverDetailsProps = {
  /** The receiver, by name: for the toasts and the note. */
  name: string;
  /** The amount to pay them, as the server worked it out. */
  satang: Satang;
  /** Their Receiving method, masked. Null: nothing on file. */
  account: ReceiverAccount | null;
  /** Other words for "nothing on file" (a Name-only Member has no account to add). */
  emptyNote?: { title: string; body: string };
  /**
   * The show / copy action for the number. Leave out where the number is never copied: a PromptPay that
   * is paid by QR only gets no copy button and no sheet, and is told to use the QR.
   */
  revealAction?: RevealAccountAction;
  /**
   * PromptPay: the QR with the exact amount, for "บันทึก QR": the picture, or the action that fetches it on
   * the tap (see SaveQrButton). `href` opens it (leave out where it already shows).
   */
  qr?: { svg: string | LoadQrAction; fileName: string; href?: string };
  toast?: ToastPlace;
  className?: string;
};

/**
 * How to pay one receiver (SUC-87): their PromptPay or bank account, masked, with a copy button on the
 * number and on the amount. The whole number is never in the page: a tap asks the server for it (the
 * action runs its gate again), puts it on the clipboard and keeps nothing. Only when the browser refuses
 * the clipboard does it show, once, in a sheet that forgets it on close (ADR 0008 §7.3, §7.4).
 */
export function ReceiverDetails({ name, satang, account, emptyNote, revealAction, qr, toast = "tabBar", className }: ReceiverDetailsProps) {
  const strings = {
    pay: useText("pay", thPay),
    limits: useText("limits", thLimits),
    receiverDetails: useText("receiverDetails", thReceiverDetails),
    banks: useText("banks", thBanks),
  };
  const t = strings.receiverDetails;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const hide = useCallback(() => setNotice(null), []);
  // Set only by a clipboard write that failed, and cleared when the sheet closes.
  const [shown, setShown] = useState<RevealedAccount | null>(null);

  if (!account) {
    const note = emptyNote ?? { title: format(t.none.title, { name }), body: format(t.none.body, { name }) };
    return (
      <section className={cn("border-l-4 border-ink px-4 py-3.5 text-left", className)}>
        <h4 className="m-0 flex items-center gap-2 text-[15px] leading-[1.35] font-bold">
          <Icon icon={MessageCircleQuestion} size={18} />
          {note.title}
        </h4>
        <p className="m-0 mt-1.5 text-[14px] leading-[1.45] font-medium text-pretty">{note.body}</p>
      </section>
    );
  }

  const isBank = account.kind === "bank";
  const numberLabel = isBank ? t.label.number : t.label.promptPay;

  const copyNumber = async () => {
    if (!revealAction || busy) return;
    setBusy(true);
    setNotice(null);
    // The answer lives in this call only: the clipboard gets the number, and nothing else keeps it.
    let answer: ActionResult<RevealedAccount> | undefined;
    const number = revealAction().then((result) => {
      answer = result;
      if (!result.ok) throw new Error("refused");
      return result.data.number;
    });
    try {
      await writeClipboard(number);
      setNotice({ ok: true, message: format(isBank ? t.toast.bankNumber : t.toast.promptPayNumber, { name }) });
    } catch {
      await number.catch(() => undefined);
      const result = answer as ActionResult<RevealedAccount> | undefined;
      if (result?.ok) {
        // The server handed it out but the browser refused the clipboard: show it, this once.
        setShown(result.data);
      } else if (result?.error === "rate_limited") {
        setNotice({ ok: false, message: strings.limits.tryLater });
      } else {
        setNotice({ ok: false, message: t.refused });
        // The transfer this card shows may be gone: read the page again.
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const copyAmount = async () => {
    try {
      await writeClipboard(Promise.resolve(bahtForPaste(satang)));
      setNotice({ ok: true, message: t.toast.amount });
    } catch {
      setNotice({ ok: false, message: t.copyFailed.title });
    }
  };

  const copyButton = (label: string, onClick: () => void, working = false) => (
    <Button variant="secondary" size="sm" icon={Copy} aria-label={format(t.copyWhat, { what: label })} busy={working} onClick={onClick} className="shrink-0">
      <span className="max-[359px]:sr-only">{t.copy}</span>
    </Button>
  );
  const masked = (
    <>
      <span aria-hidden="true">{format(t.masked, { last4: account.last4 })}</span>
      <span className="sr-only">{format(t.maskedSr, { last4: account.last4 })}</span>
    </>
  );
  // As a bank app shows it: always two decimals ("1,250.00").
  const amount = `${bahtParts(satang - (satang % 100)).digits}.${bahtForPaste(satang).slice(-2)}`;

  return (
    <div className={className}>
      <dl className="m-0">
        {isBank ? <Line label={t.label.bank} value={strings.banks[account.bankCode]} mono={false} /> : null}
        <Line label={numberLabel} value={masked} action={revealAction ? copyButton(numberLabel, copyNumber, busy) : undefined} />
        {isBank ? <Line label={t.label.name} value={account.shortName} mono={false} /> : null}
        <Line label={t.label.amount} value={amount} action={copyButton(t.label.amount, copyAmount)} />
      </dl>
      {!isBank && !revealAction ? <p className="m-0 mt-1 text-small text-ink-muted">{t.noCopy}</p> : null}
      {qr ? (
        <div className="mt-3 grid justify-items-start gap-2">
          {qr.href ? (
            <Link href={qr.href} className={buttonVariants({ variant: "secondary", block: true })}>
              <Icon icon={QrCode} />
              <span>{format(t.showQr, { amount: formatBaht(satang) })}</span>
            </Link>
          ) : null}
          <SaveQrButton svg={qr.svg} fileName={qr.fileName} toast={toast} />
        </div>
      ) : null}
      <NoticeToast notice={notice} onDismiss={hide} place={toast} />

      <Sheet
        open={shown !== null}
        onOpenChange={(next) => !next && setShown(null)}
        title={t.copyFailed.title}
        footer={
          <Button block onClick={() => setShown(null)}>
            {t.copyFailed.close}
          </Button>
        }
      >
        {shown ? (
          <>
            <p className="m-0 text-body text-pretty">{t.copyFailed.body}</p>
            <dl className="m-0 mt-3">
              {isBank ? <Line label={t.label.bank} value={strings.banks[account.bankCode]} mono={false} /> : null}
              <Line label={numberLabel} value={<span className="select-all">{shown.number}</span>} />
              {shown.kind === "bank" ? <Line label={t.label.name} value={shown.name} mono={false} /> : null}
              <Line label={t.label.amount} value={<span className="select-all">{amount}</span>} />
            </dl>
            <p className="m-0 mt-3 text-small text-ink-muted">{t.copyFailed.hiddenAgain}</p>
          </>
        ) : null}
      </Sheet>
    </div>
  );
}
