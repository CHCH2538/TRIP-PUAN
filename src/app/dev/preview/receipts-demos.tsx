"use client";

// SUC-21 Receipts for the design system preview (dev only): the photo field, the full-screen view,
// the waiver (sheet and line; no undo in SUC-21) and the "ขาดใบเสร็จ" mark, each in the S11 and S13 slots it fills.
// Uploads are fake: pick any photo; the next upload succeeds or fails as chosen below.
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { Amount } from "@/components/tp/amount";
import { Button } from "@/components/tp/button";
import { List, ListRow, RowIcon } from "@/components/tp/list-row";
import { buttonVariants } from "@/components/tp/button-variants";
import { tripStyle } from "@/components/tp/trip-style";
import { ExpenseDetail, type ExpenseDetailProps } from "@/app/(app)/trips/[tripId]/expenses/_components/expense-detail";
import { PoolExpenseForm } from "@/app/(app)/trips/[tripId]/expenses/_components/pool-expense-form";
import { ReceiptField, receiptIssue, type ReceiptFieldStatus } from "@/app/(app)/trips/[tripId]/expenses/_components/receipt-field";
import { ReceiptMarkedTitle, ReceiptMissingPill, ReceiptWaivedLine } from "@/app/(app)/trips/[tripId]/expenses/_components/receipt-mark";
import { ExpenseReceipt } from "@/app/(app)/trips/[tripId]/expenses/_components/receipt-section";
import type { ReceiptState } from "@/app/(app)/trips/[tripId]/expenses/_components/receipt-src";
import { ReceiptThumb } from "@/app/(app)/trips/[tripId]/expenses/_components/receipt-viewer";
import { WaiveReceiptSheet } from "@/app/(app)/trips/[tripId]/expenses/_components/receipt-waiver";
import type { ExpenseFormAction, ExpenseMember } from "@/app/(app)/trips/[tripId]/expenses/_components/types";
import { splitEqually } from "@/domain/split";
import { cn } from "@/lib/utils";
import { getStrings } from "@/strings";
import demoReceipt from "./demo-receipt.jpg";

const HERE = "/dev/preview";
const CLOSE = `${HERE}#receipts`;
const RECEIPT = demoReceipt.src;
/** A root-relative image that isn't there: the viewer's "โหลดรูปไม่ได้". */
const BROKEN = "/dev/preview/no-such-receipt.jpg";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Example names only. ต้น is the Trip creator, แพร the Money holder, นุ่น the viewer.
const MEMBERS: ExpenseMember[] = [
  { memberId: "m1", displayName: "ต้น" },
  { memberId: "m2", displayName: "มายด์" },
  { memberId: "m3", displayName: "นุ่น", isViewer: true },
  { memberId: "m4", displayName: "บีม" },
  { memberId: "m5", displayName: "ฟ้า" },
  { memberId: "m6", displayName: "แพร" },
];
const TON = MEMBERS[0]!;
const PRAE = MEMBERS[5]!;
const LONG_NAME: ExpenseMember = { memberId: "m9", displayName: "มายด์ ณัฐณิชาภัทรวรินทร์ ศรีสุวรรณวงศ์" };

const ok: ExpenseFormAction = async () => {
  await wait(1200);
  return { ok: true, data: undefined };
};
const failedAction: ExpenseFormAction = async () => {
  await wait(700);
  return { ok: false, error: "failed" };
};
const forbiddenAction: ExpenseFormAction = async () => {
  await wait(500);
  return { ok: false, error: "forbidden" };
};
const closedAction: ExpenseFormAction = async () => {
  await wait(500);
  return { ok: false, error: "closed" };
};
const attachedAction: ExpenseFormAction = async () => {
  await wait(500);
  return { ok: false, error: "invalid", issues: [{ path: "receipt", code: "attached" }] };
};

function State({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      {children}
    </div>
  );
}

function Screen({ children }: { children: ReactNode }) {
  return (
    <div className="border-2 border-dashed border-line px-3 pb-4" style={tripStyle("mint")}>
      {children}
    </div>
  );
}

/** The field with a fake upload: 1.2 s, then attached or failed. */
function FieldHarness({ need, failNext = false, src }: { need: "pool" | "side"; failNext?: boolean; src?: string }) {
  const [status, setStatus] = useState<ReceiptFieldStatus>("idle");
  const [saved, setSaved] = useState(src);
  const run = useRef(0);
  const upload = async () => {
    const mine = ++run.current;
    setStatus("uploading");
    await wait(1200);
    if (mine === run.current) setStatus(failNext ? "failed" : "idle");
  };
  return (
    <ReceiptField
      need={need}
      src={saved}
      status={status}
      expenseTitle="ข้าวเย็นวันแรก"
      onPick={() => void upload()}
      onRetry={() => void upload()}
      onRemove={() => {
        run.current++;
        setStatus("idle");
        setSaved(undefined);
      }}
    />
  );
}

/** A static state, for the screenshot: nothing happens on pick. */
function FieldStill(props: { status: ReceiptFieldStatus; src?: string; error?: string; need?: "pool" | "side" }) {
  return <ReceiptField need={props.need ?? "pool"} src={props.src} status={props.status} error={props.error} expenseTitle="ข้าวเย็นวันแรก" onPick={() => {}} onRemove={() => {}} />;
}

const shares = (total: number) =>
  splitEqually(total, MEMBERS.map((m) => m.memberId)).map(({ memberId, satang }) => ({ member: MEMBERS.find((m) => m.memberId === memberId)!, satang }));

const DINNER: ExpenseDetailProps["expense"] = {
  expenseId: "r1",
  title: "ข้าวเย็นวันแรก",
  satang: 77_500,
  spentOn: "2027-04-12",
  category: { categoryId: "food", name: "อาหาร", defaultKey: "food" },
  recordedBy: PRAE,
  recordedAt: "2027-04-12T12:42:00Z",
  isEdited: false,
  shares: shares(77_500),
  chargedToAll: true,
};

const sheetHref = (state: SheetState) => `${HERE}?receipt-sheet=${state}#receipts`;
const WAIVE = { href: sheetHref("waive"), openerId: "receipt-waive-demo" };

function Detail({ receipt, manager }: { receipt: ReceiptState; manager?: boolean }) {
  return (
    <Screen>
      <ExpenseDetail
        expense={DINNER}
        historyHref={`${HERE}/pool-log/history?record=r1`}
        backHref={CLOSE}
        manage={manager ? { editHref: sheetHref("add"), deleteHref: CLOSE } : undefined}
        receiptSlot={
          <ExpenseReceipt
            receipt={receipt}
            expenseTitle={DINNER.title}
            attachHref={manager ? sheetHref("add") : undefined}
            waive={manager && receipt.kind === "missing" ? WAIVE : undefined}
          />
        }
      />
    </Screen>
  );
}

type SheetState = "add" | "waive" | "waive-failed" | "waive-forbidden" | "waive-closed" | "waive-attached";
const LABELS: Record<SheetState, string> = {
  add: "S11 add expense with the receipt slot filled (fake upload)",
  waive: "Waive confirm sheet: the exact line everyone will see, then ยกเว้นใบเสร็จ (closes after 1.2 s)",
  "waive-failed": "Waive, failed: a retry line (submits on open)",
  "waive-forbidden": "Waive, no longer Trip creator or Money holder (submits on open)",
  "waive-closed": "Waive, Trip Closed (submits on open)",
  "waive-attached": "Waive, a Receipt landed meanwhile (submits on open)",
};

function SheetFromQuery() {
  const params = useSearchParams();
  const raw = params.get("receipt-sheet");
  const state = raw && raw in LABELS ? (raw as SheetState) : null;

  // The error states submit once the sheet has mounted, as expenses-demos does.
  useEffect(() => {
    if (!state || state === "add" || state === "waive") return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const run = () => {
      const form = document.querySelector<HTMLFormElement>("[role=dialog] form");
      if (!form) {
        if (tries++ < 30) timer = setTimeout(run, 200);
        return;
      }
      form.requestSubmit();
    };
    timer = setTimeout(run, 450);
    return () => clearTimeout(timer);
  }, [state]);

  if (!state) return null;
  if (state === "add") {
    return (
      <PoolExpenseForm
        members={MEMBERS}
        categories={[{ categoryId: "food", name: "อาหาร", defaultKey: "food" }]}
        defaultCategoryId="food"
        today="2027-04-12"
        poolSatang={1_842_000}
        moneyHolderName="แพร"
        action={ok}
        closeHref={CLOSE}
        receiptSlot={<FieldHarness need="pool" />}
      />
    );
  }
  const action =
    state === "waive-failed"
      ? failedAction
      : state === "waive-forbidden"
        ? forbiddenAction
        : state === "waive-closed"
          ? closedAction
          : state === "waive-attached"
            ? attachedAction
            : ok;
  return (
    <WaiveReceiptSheet
      key={state}
      tripId="t1"
      expense={{ expenseId: "r1", title: DINNER.title, satang: DINNER.satang }}
      viewer={{ ...TON, isViewer: true }}
      action={action}
      closeHref={CLOSE}
      openerId={WAIVE.openerId}
    />
  );
}

export function ReceiptsDemos() {
  const t = getStrings().poolLog;
  const [failNext, setFailNext] = useState(false);

  return (
    <>
      <State label="sheets (open from the query)">
        <ul className="m-0 grid list-none gap-2 p-0">
          {(Object.keys(LABELS) as SheetState[]).map((state) => (
            <li key={state} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link href={sheetHref(state)} scroll={false} className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}>
                {state}
              </Link>
              <span className="text-small text-ink-muted" lang="en">
                {LABELS[state]}
              </span>
            </li>
          ))}
        </ul>
      </State>

      <State label="ReceiptField, Pool expense, try it: pick any photo (fake upload). Next upload:">
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="fake upload outcome" lang="en">
          <Button size="sm" variant={failNext ? "secondary" : "primary"} aria-pressed={!failNext} onClick={() => setFailNext(false)}>
            succeeds
          </Button>
          <Button size="sm" variant={failNext ? "primary" : "secondary"} aria-pressed={failNext} onClick={() => setFailNext(true)}>
            fails
          </Button>
        </div>
        <FieldHarness key={String(failNext)} need="pool" failNext={failNext} />
      </State>
      <State label="ReceiptField, Side expense: (ไม่ใส่ก็ได้), no 'needed' line">
        <FieldHarness need="side" />
      </State>
      <State label="ReceiptField, edit: the saved Receipt (tap the thumbnail for full screen)">
        <FieldStill status="idle" src={RECEIPT} />
      </State>
      <State label="ReceiptField, uploading: thumbnail dimmed, เปลี่ยนรูป inert, เอารูปออก cancels">
        <FieldStill status="uploading" src={RECEIPT} />
      </State>
      <State label="ReceiptField, upload failed: the photo stays, with ลองอีกครั้ง">
        <FieldStill status="failed" src={RECEIPT} />
      </State>
      <State label="ReceiptField, server refused the photo (receipt / not_image)">
        <FieldStill status="idle" error={receiptIssue("not_image", getStrings().receipts.field.issues)} />
      </State>

      <State label="ReceiptViewer: the thumbnail opens it; Escape or the round X closes, focus comes back">
        <div className="flex flex-wrap items-end gap-6">
          <ReceiptThumb src={RECEIPT} alt="รูปใบเสร็จของ ข้าวเย็นวันแรก" />
          <ReceiptThumb src={BROKEN} alt="รูปใบเสร็จของ ค่ารถ" />
          <span className="text-small text-ink-muted" lang="en">
            right: an image that fails to load (โหลดรูปไม่ได้)
          </span>
        </div>
      </State>

      <State label="Mark: the pill alone, and the waived line (long LINE name wraps)">
        <div className="grid justify-items-start gap-3">
          <ReceiptMissingPill />
          <ReceiptWaivedLine by={TON} at="2027-04-12T13:05:00Z" />
          <ReceiptWaivedLine by={LONG_NAME} at="2027-04-11T02:30:00Z" />
        </div>
      </State>

      <State label="Pool log rows: ขาดใบเสร็จ follows the title as inline text (goes to the next line whole when it doesn't fit; SUC-83); waived and attached rows carry no mark">
        <Screen>
          <List>
            {[
              { title: "ข้าวเย็นวันแรก", sub: "อาหาร · หาร 6 คน", satang: 77_500, missing: true },
              { title: "ค่าเช่ารถตู้พร้อมคนขับ ไป-กลับ สองวันเต็ม รวมค่าน้ำมันและทางด่วน", sub: "เดินทาง · หาร 6 คน", satang: 640_000, missing: true },
              { title: "Water", sub: "เครื่องดื่ม · หาร 6 คน", satang: 12_000, missing: true },
              { title: "Supercalifragilisticexpialidocious-souvenirs", sub: "ของฝาก · หาร 2 คน", satang: 45_000, missing: true },
              { title: "ค่าเข้าชม", sub: "กิจกรรม · หาร 4 คน", satang: 120_000, missing: false },
              { title: "น้ำแข็งไส", sub: "เครื่องดื่ม · หาร 3 คน", satang: 10_000, missing: false },
            ].map((row) => (
              <ListRow
                key={row.title}
                href={CLOSE}
                chevron
                lead={<RowIcon icon={ArrowUpRight} />}
                title={<ReceiptMarkedTitle missing={row.missing}>{row.title}</ReceiptMarkedTitle>}
                sub={row.sub}
                end={
                  <>
                    <Amount satang={-row.satang} size="sm" />
                    <span className="text-small text-ink-muted">{t.row.out}</span>
                  </>
                }
              />
            ))}
          </List>
        </Screen>
      </State>

      <State label="S13 receiptSlot, Receipt attached (every Member)">
        <Detail receipt={{ kind: "attached", src: RECEIPT }} />
      </State>
      <State label="S13 receiptSlot, missing, Member view: the mark and what completes it, no actions">
        <Detail receipt={{ kind: "missing" }} />
      </State>
      <State label="S13 receiptSlot, missing, Trip creator or Money holder: แนบรูปใบเสร็จ and ยกเว้นใบเสร็จ (opens the sheet)">
        <Detail receipt={{ kind: "missing" }} manager />
      </State>
      <State label="S13 receiptSlot, waived, Member view">
        <Detail receipt={{ kind: "waived", by: TON, at: "2027-04-12T13:05:00Z" }} />
      </State>
      <State label="S13 receiptSlot, waived by themself, Trip creator view: no undo (SUC-21 has none), a photo can still be attached">
        <Detail receipt={{ kind: "waived", by: { ...PRAE, isViewer: true }, at: "2027-04-12T13:05:00Z" }} manager />
      </State>
      <State label="S13 receiptSlot, Side expense with no photo: never marked">
        <Detail receipt={{ kind: "notNeeded" }} />
      </State>

      <Suspense>
        <SheetFromQuery />
      </Suspense>
    </>
  );
}
