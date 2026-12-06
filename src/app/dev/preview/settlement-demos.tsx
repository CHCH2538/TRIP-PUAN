"use client";

// SUC-27 the Settlement, for the design system preview (dev only). Example people and amounts only.
import { useState, type ReactNode } from "react";
import { Share2, Wallet } from "lucide-react";
import { Button, Icon, List, ListRow, TopBar } from "@/components/tp";
import type { Satang } from "@/domain/money";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import type { PayDetails } from "@/app/(app)/trips/[tripId]/settlement/_components/pay-card";
import { SettlementList } from "@/app/(app)/trips/[tripId]/settlement/_components/settlement-list";
import { SettlementSection } from "@/app/(app)/trips/[tripId]/settlement/_components/settlement-section";
import { TransferSheet, type TransferSheetProps } from "@/app/(app)/trips/[tripId]/settlement/_components/transfer-sheet";
import type { SettlementAction, SettlementParty, SettlementTransfer } from "@/app/(app)/trips/[tripId]/settlement/_components/types";
import type { FormAction } from "@/app/(app)/trips/[tripId]/collections/_components/types";
import { getStrings, locales } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { sampleQrSvg } from "./fixtures";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const TODAY = "2027-04-10";

const m = (name: string, isMe = false): SettlementParty => ({ kind: "member", memberId: name, displayName: name, isMe });
const pool = (holderIsMe = false): SettlementParty => ({ kind: "pool", holderName: "แพร", holderIsMe });

/** As นุ่น: pays ต้น. Everyone else for the whole list. */
function transfersAs(me: string): SettlementTransfer[] {
  const p = (name: string) => m(name, name === me);
  return [
    { transferId: "x1", from: p("นุ่น"), to: p("ต้น"), satang: 77_000 as Satang, status: "todo", receiverHasPromptPay: true, href: "#settlement-sheets" },
    { transferId: "x2", from: p("กาย"), to: p("ต้น"), satang: 31_000 as Satang, status: "sent", sentAt: "2027-04-10T13:12:00Z", receiverHasPromptPay: true, href: "#settlement-sheets" },
    { transferId: "x3", from: pool(me === "แพร"), to: p("ฟ้า"), satang: 42_050 as Satang, status: "received", sentAt: "2027-04-10T09:00:00Z", receivedAt: "2027-04-10T09:30:00Z", receiverHasPromptPay: true, href: "#settlement-sheets" },
    { transferId: "x4", from: p("บอม"), to: p("มิ้นท์"), satang: 12_500 as Satang, status: "todo", receiverHasPromptPay: false, href: "#settlement-sheets" },
  ];
}

/**
 * SUC-82: ป้าแดง is a Name-only Member, so somebody confirms for her. `by` creator: ต้น does.
 * `by` payer: nobody else in the Trip has an account, so the payer's own tap closes it.
 */
function behalfAs(me: string, by: "creator" | "payer" = "creator"): SettlementTransfer[] {
  const p = (name: string) => m(name, name === me);
  const onBehalf = by === "creator" ? { by, mayConfirm: me === "ต้น", confirmerName: "ต้น" } : { by, mayConfirm: me === "นุ่น" };
  return [
    { transferId: "b1", from: p("นุ่น"), to: p("ป้าแดง"), satang: 45_000 as Satang, status: "todo", onBehalf, receiverHasPromptPay: false, href: "#settlement-sheets" },
    { transferId: "b2", from: p("กาย"), to: p("ป้าแดง"), satang: 18_000 as Satang, status: "sent", sentAt: "2027-04-10T13:12:00Z", onBehalf, receiverHasPromptPay: false, href: "#settlement-sheets" },
  ];
}
const behalfDone = (sole: boolean): SettlementTransfer => ({
  ...behalfAs("นุ่น")[0]!,
  status: "received",
  sentAt: "2027-04-10T09:00:00Z",
  receivedAt: "2027-04-10T09:30:00Z",
  onBehalf: undefined,
  receivedOnBehalf: { by: sole ? "นุ่น" : "ต้น", sole },
});

const okAction: SettlementAction = async () => {
  await wait(1200);
  return { ok: true, data: undefined };
};
const changedAction: SettlementAction = async () => {
  await wait(800);
  return { ok: false, error: "changed" };
};
const receivedFirstAction: SettlementAction = async () => {
  await wait(800);
  return { ok: false, error: "received" };
};
const startAction: FormAction = async () => {
  await wait(1500);
  return { ok: true, data: undefined };
};

const shareSlot = (
  <Button variant="secondary" icon={Share2} className="px-4">
    แชร์ในกลุ่ม
  </Button>
);

// SUC-87: the payer's cards. Placeholder numbers only (all zeros): what a page carries is masked, and
// the whole number comes from the show / copy action, which here just answers after a moment.
const BANK_DETAILS: PayDetails = {
  account: { kind: "bank", bankCode: "004", last4: "0000", shortName: "ชื่อ ต." },
  revealAction: async () => {
    await wait(600);
    return { ok: true, data: { kind: "bank", number: "0000000000", name: "ชื่อ ตัวอย่างเต็ม" } };
  },
};
const PROMPTPAY_DETAILS: PayDetails = {
  account: { kind: "promptpay", last4: "0000" },
  qrAction: async () => {
    await wait(600);
    return { ok: true, data: { svg: sampleQrSvg(5) } };
  },
  revealAction: async () => {
    await wait(600);
    return { ok: true, data: { kind: "promptpay", number: "0800000000" } };
  },
};
/** A PromptPay paid by QR only (a national ID number): no show / copy action. */
const QR_ONLY_DETAILS: PayDetails = { account: { kind: "promptpay", last4: "0000" }, qrAction: async () => ({ ok: true, data: { svg: sampleQrSvg(7) } }) };

/** As นุ่น, who pays five people: one of each state the designer drew. */
const payTransfers: SettlementTransfer[] = [
  { transferId: "p1", from: m("นุ่น", true), to: m("ต้น"), satang: 125_000 as Satang, status: "todo", receiverHasPromptPay: true, href: "#settlement-sheets" },
  { transferId: "p2", from: m("นุ่น", true), to: m("ฟ้า"), satang: 42_050 as Satang, status: "todo", receiverHasPromptPay: true, href: "#settlement-sheets" },
  { transferId: "p3", from: m("นุ่น", true), to: m("มิ้นท์"), satang: 77_000 as Satang, status: "todo", receiverHasPromptPay: false, href: "#settlement-sheets" },
  { transferId: "p4", from: m("นุ่น", true), to: m("บอม"), satang: 12_500 as Satang, status: "todo", receiverHasPromptPay: false, href: "#settlement-sheets" },
  { transferId: "p5", from: m("นุ่น", true), to: m("กาย"), satang: 31_000 as Satang, status: "sent", sentAt: "2027-04-10T13:12:00Z", receiverHasPromptPay: false, href: "#settlement-sheets" },
];
const payDetails: Record<string, PayDetails> = { p1: PROMPTPAY_DETAILS, p2: QR_ONLY_DETAILS, p3: BANK_DETAILS, p4: { account: null }, p5: BANK_DETAILS };

/**
 * Makes the next clipboard write inside it fail, as a browser that refuses does, then puts the real
 * one back: for the "copy failed" sheet. Dev preview only.
 */
function RefusingClipboard({ children }: { children: ReactNode }) {
  const refuseOnce = () => {
    const clipboard = navigator.clipboard as (Clipboard & { tpRefusing?: boolean }) | undefined;
    if (!clipboard || clipboard.tpRefusing) return;
    const real = clipboard.write.bind(clipboard);
    clipboard.tpRefusing = true;
    clipboard.write = async (items) => {
      clipboard.write = real;
      clipboard.tpRefusing = false;
      // Read what was offered first, as a browser does, so the action's answer is there for the sheet.
      await Promise.all(items.flatMap((item) => item.types.map((type) => item.getType(type))));
      throw new DOMException("refused", "NotAllowedError");
    };
  };
  return <div onClickCapture={refuseOnce}>{children}</div>;
}

/** Stands in for MyPromptPayRow (SUC-38, another PR). */
const promptPayRow = (
  <List>
    <ListRow
      href="#settlement"
      lead={
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-dashed border-ink">
          <Icon icon={Wallet} size={20} />
        </span>
      }
      title="พร้อมเพย์รับเงินของฉัน"
      sub="ยังไม่ได้ใส่ · ใส่ไว้ คนที่โอนให้คุณจะสแกนจ่ายได้"
      chevron
    />
  </List>
);

function State({ id, label, children }: { id?: string; label: string; children: ReactNode }) {
  return (
    <div id={id} className="mt-6 scroll-mt-4">
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      <div className="border-2 border-dashed border-line px-4 pb-4">{children}</div>
    </div>
  );
}

type SheetDemo = { key: string; label: string; props: Omit<TransferSheetProps, "closeHref" | "today"> };

const SHEETS: SheetDemo[] = [
  { key: "pay-qr", label: "payer · QR (นุ่น → ต้น)", props: { transfer: transfersAs("นุ่น")[0]!, qr: { svg: sampleQrSvg(5), masked: "xxx-xxx-5512" as MaskedPromptPayId }, markSentAction: okAction } },
  {
    key: "pay-noqr",
    label: "payer · receiver has nothing on file (บอม → มิ้นท์)",
    props: { transfer: transfersAs("บอม")[3]!, markSentAction: okAction, details: { account: null } },
  },
  {
    key: "pay-bank",
    label: "87 · payer · receiver has a bank account (บอม → มิ้นท์)",
    props: { transfer: transfersAs("บอม")[3]!, markSentAction: okAction, details: BANK_DETAILS },
  },
  {
    key: "pay-changed-account",
    label: "payer · receiver changed account this week",
    props: { transfer: transfersAs("นุ่น")[0]!, qr: { svg: sampleQrSvg(7), masked: "xxx-xxx-9030" as MaskedPromptPayId }, markSentAction: okAction, accountChanged: { holderName: "ต้น", changedOn: "2027-04-09" } },
  },
  { key: "pay-sent", label: "payer · told, waiting (กาย → ต้น)", props: { transfer: transfersAs("กาย")[1]!, qr: { svg: sampleQrSvg(5), masked: "xxx-xxx-5512" as MaskedPromptPayId } } },
  { key: "receive-sent", label: "receiver · payer told (ต้น ← กาย)", props: { transfer: transfersAs("ต้น")[1]!, receiveAction: okAction } },
  { key: "receive-todo", label: "receiver · not told yet, cash is fine (ต้น ← นุ่น)", props: { transfer: transfersAs("ต้น")[0]!, receiveAction: okAction } },
  { key: "receive-changed", label: "receiver · worked out again meanwhile (press ได้รับแล้ว)", props: { transfer: transfersAs("ต้น")[0]!, receiveAction: changedAction } },
  { key: "pool-pay", label: "Money holder pays from the Pool wallet (แพร)", props: { transfer: { ...transfersAs("แพร")[2]!, status: "todo", receivedAt: undefined, sentAt: undefined }, qr: { svg: sampleQrSvg(9), masked: "xxx-xxx-7781" as MaskedPromptPayId }, markSentAction: okAction } },
  { key: "done", label: "done · first view (celebration)", props: { transfer: transfersAs("ฟ้า")[2]!, celebrate: true, shareSlot } },
  { key: "done-still", label: "done · revisit (end frame)", props: { transfer: transfersAs("ฟ้า")[2]!, shareSlot } },
  { key: "viewer", label: "someone else's (มิ้นท์ looking at กาย → ต้น)", props: { transfer: transfersAs("มิ้นท์")[1]! } },
  // SUC-82
  { key: "behalf-pay", label: "82 · payer · Name-only receiver (นุ่น → ป้าแดง)", props: { transfer: behalfAs("นุ่น")[0]!, markSentAction: okAction } },
  { key: "behalf-sent", label: "82 · payer · told, can undo (กาย → ป้าแดง)", props: { transfer: behalfAs("กาย")[1]!, undoSentAction: okAction } },
  { key: "behalf-undone", label: "82 · payer · straight after undo (toast)", props: { transfer: { ...behalfAs("กาย")[1]!, status: "todo", sentAt: undefined }, markSentAction: okAction, undone: true } },
  { key: "behalf-undo-late", label: "82 · payer · undo too late (press ยกเลิก)", props: { transfer: behalfAs("กาย")[1]!, undoSentAction: receivedFirstAction } },
  { key: "behalf-confirm", label: "82 · ต้น confirms for ป้าแดง · payer told (press for the confirm step)", props: { transfer: behalfAs("ต้น")[1]!, receiveAction: okAction } },
  { key: "behalf-confirm-todo", label: "82 · ต้น confirms for ป้าแดง · payer not told yet", props: { transfer: behalfAs("ต้น")[0]!, receiveAction: okAction } },
  { key: "behalf-solo", label: "82 · payer · nobody else can confirm (press for the confirm step)", props: { transfer: behalfAs("นุ่น", "payer")[0]!, receiveAction: okAction } },
  { key: "behalf-viewer", label: "82 · someone else's (มิ้นท์ looking at กาย → ป้าแดง)", props: { transfer: behalfAs("มิ้นท์")[1]! } },
  { key: "behalf-done", label: "82 · done · ต้น confirmed for ป้าแดง", props: { transfer: behalfDone(false), shareSlot } },
  { key: "behalf-done-solo", label: "82 · done · closed by its payer", props: { transfer: behalfDone(true), shareSlot } },
];

export function SettlementDemos() {
  const [open, setOpen] = useState<{ key: string; n: number } | null>(null);
  const sheet = SHEETS.find((s) => s.key === open?.key);

  return (
    <>
      <h3 className="m-0 mt-6 text-[15px] font-bold" lang="en">
        Trip home section (settlementSlot)
      </h3>
      <State label="not started · Trip creator or Money holder">
        <SettlementSection started={false} canStart startAction={startAction} starterNames={["ต้น", "แพร"]} />
      </State>
      <State label="not started · everyone else">
        <SettlementSection started={false} canStart={false} starterNames={["ต้น", "แพร"]} />
      </State>
      <State id="settlement-payer" label="นุ่น pays · one primary for the next transfer">
        <SettlementSection started transfers={transfersAs("นุ่น")} listHref="#settlement-list" pay={{ details: { x1: PROMPTPAY_DETAILS }, version: "v", markSentAction: okAction }} />
      </State>
      <State label="ต้น receives · one told, one not · nothing on file yet">
        <SettlementSection started transfers={transfersAs("ต้น")} listHref="#settlement-list" myPromptPaySlot={promptPayRow} />
      </State>
      <State label="87 · ต้น receives · a bank account on file: what payers see, and the way to change it">
        <SettlementSection started transfers={transfersAs("ต้น")} listHref="#settlement-list" shownAs={{ method: "กสิกรไทย ···· 0000", changeHref: "#settlement" }} />
      </State>
      <State label="แพร (Money holder) paid out of the Pool wallet · a record changed after it started">
        <SettlementSection started transfers={transfersAs("แพร")} listHref="#settlement-list" recalculatedOn="2027-04-10" />
      </State>
      <State label="บอม pays มิ้นท์, who has nothing on file">
        <SettlementSection started transfers={transfersAs("บอม")} listHref="#settlement-list" pay={{ details: { x4: { account: null } }, version: "v", markSentAction: okAction }} />
      </State>
      <State id="settlement-behalf" label="SUC-82 · นุ่น pays ป้าแดง (Name-only) · ต้น confirms for her">
        <SettlementSection started transfers={[...behalfAs("นุ่น"), ...transfersAs("นุ่น").slice(1)]} listHref="#settlement-list" />
      </State>
      <State id="settlement-behalf-confirmer" label="SUC-82 · ต้น · two wait for him to confirm for ป้าแดง">
        <SettlementSection started transfers={[...transfersAs("ต้น"), ...behalfAs("ต้น")]} listHref="#settlement-list" />
      </State>
      <State label="วรรณ · nothing to pay or receive">
        <SettlementSection started transfers={transfersAs("วรรณ")} listHref="#settlement-list" />
      </State>

      <h3 id="settlement-pay-cards" className="m-0 mt-8 scroll-mt-4 text-[15px] font-bold" lang="en">
        The payer&apos;s cards (SUC-87): Thai, then English
      </h3>
      {(["th", "en"] as const).map((locale) => (
        <StringsProvider key={locale} locale={locale} strings={locales[locale]}>
          <State label={`${locale} · PromptPay · PromptPay by QR only (no copy) · bank · nothing on file · told`}>
            <div lang={locale}>
              <SettlementSection started transfers={payTransfers} listHref="#settlement-list" pay={{ details: payDetails, version: "v", markSentAction: okAction }} />
            </div>
          </State>
          <State label={`${locale} · copy failed: press the number's copy button (this box makes the clipboard refuse once)`}>
            <RefusingClipboard>
              <div lang={locale}>
                <SettlementSection started transfers={[payTransfers[2]!]} listHref="#settlement-list" pay={{ details: payDetails, version: "v", markSentAction: okAction }} />
              </div>
            </RefusingClipboard>
          </State>
          <State label={`${locale} · the transfers changed before the tap (press the button)`}>
            <div lang={locale}>
              <SettlementSection started transfers={[payTransfers[2]!]} listHref="#settlement-list" pay={{ details: payDetails, version: "v", markSentAction: changedAction }} />
            </div>
          </State>
        </StringsProvider>
      ))}

      <h3 id="settlement-list" className="m-0 mt-8 scroll-mt-4 text-[15px] font-bold" lang="en">
        Every transfer (S06c progress)
      </h3>
      <State label="as นุ่น · 1 of 4 received">
        <TopBar as="h2" title={getStrings().settlement.list.screenTitle} backHref="#settlement" />
        <SettlementList transfers={transfersAs("นุ่น")} shareSlot={shareSlot} />
      </State>
      <State label="all received">
        <TopBar as="h2" title={getStrings().settlement.list.screenTitle} backHref="#settlement" />
        <SettlementList transfers={transfersAs("นุ่น").map((x) => ({ ...x, status: "received" as const }))} shareSlot={shareSlot} />
      </State>

      <h3 id="settlement-sheets" className="m-0 mt-8 scroll-mt-4 text-[15px] font-bold" lang="en">
        Transfer sheet (S15): open one
      </h3>
      <div className="mt-3 flex flex-wrap gap-2">
        {SHEETS.map((s) => (
          <Button key={s.key} size="sm" variant="secondary" onClick={() => setOpen({ key: s.key, n: (open?.n ?? 0) + 1 })}>
            <span lang="en">{s.label}</span>
          </Button>
        ))}
      </div>
      {sheet && open ? <TransferSheet key={`${sheet.key}-${open.n}`} {...sheet.props} today={TODAY} closeHref="#settlement-sheets" /> : null}
    </>
  );
}
