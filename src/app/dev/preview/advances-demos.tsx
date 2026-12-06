"use client";

// SUC-22 Advances for the design system preview (dev only): the form, every row and detail state, S14's
// new section with approve and the reject sheet, the pay-back sheet, delete, and the Pool log row.
// Sheets open from `?advance-sheet=<state>`, as the real routes open them from the query.
import { Suspense, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Banner, Button, List, Section, TopBar, buttonVariants } from "@/components/tp";
import { tripStyle } from "@/components/tp/trip-style";
import { AdvanceDetail } from "@/app/(app)/trips/[tripId]/advances/_components/advance-detail";
import { AdvanceForm, type AdvanceFormProps } from "@/app/(app)/trips/[tripId]/advances/_components/advance-form";
import { advanceState } from "@/app/(app)/trips/[tripId]/advances/_components/advance-format";
import { AdvanceRow, PaidBySwitch } from "@/app/(app)/trips/[tripId]/advances/_components/advance-row";
import { DeleteAdvanceSheet } from "@/app/(app)/trips/[tripId]/advances/_components/delete-advance-sheet";
import { PayBackAdvanceSheet } from "@/app/(app)/trips/[tripId]/advances/_components/pay-back-advance-sheet";
import { RejectAdvanceSheet } from "@/app/(app)/trips/[tripId]/advances/_components/reject-advance-sheet";
import type { Advance, AdvanceFormAction } from "@/app/(app)/trips/[tripId]/advances/_components/types";
import type { ApproversView } from "@/server/data/advances";
import { MyAdvancesScreen, MyAdvancesSection } from "@/app/(app)/trips/[tripId]/advances/_components/my-advances";
import { AdvanceQueue, type AdvanceToReview } from "@/app/(app)/trips/[tripId]/approvals/_components/advance-card";
import { approvalsReviewLabel } from "@/app/(app)/trips/[tripId]/approvals/_components/review-label";
import { SavedToast } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/saved-toast";
import { splitLine } from "@/app/(app)/trips/[tripId]/expenses/_components/expense-format";
import type { ExpenseCategory, ExpenseMember } from "@/app/(app)/trips/[tripId]/expenses/_components/types";
import { PoolLogList } from "@/app/(app)/trips/[tripId]/pool-log/_components/pool-log-list";
import type { PoolLogEntry } from "@/app/(app)/trips/[tripId]/pool-log/_components/types";
import { formatBaht } from "@/domain/money";
import { splitEqually } from "@/domain/split";
import { cn } from "@/lib/utils";
import { format, getStrings } from "@/strings";

const HERE = "/dev/preview";
const CLOSE = `${HERE}#advances`;
const TODAY = "2027-04-05";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Trip order: ต้น (Trip creator), กาย, บีม (records the Advances), มายด์, ฟ้า, แพร (Money holder).
const M = {
  ton: { memberId: "m1", displayName: "ต้น" },
  guy: { memberId: "m2", displayName: "กาย" },
  beam: { memberId: "m3", displayName: "บีม" },
  mind: { memberId: "m4", displayName: "มายด์" },
  fah: { memberId: "m5", displayName: "ฟ้า" },
  prae: { memberId: "m6", displayName: "แพร" },
} satisfies Record<string, ExpenseMember>;
const MEMBERS: ExpenseMember[] = Object.values(M);
const APPROVERS: ApproversView = { kind: "holder", name: "แพร" };
// A long Latin LINE-style display name, to check wrapping at 320px.
const LONG: ExpenseMember = { memberId: "m7", displayName: "Phattharaporn_Wongsuwannakul" };

const CATEGORIES: ExpenseCategory[] = [
  { categoryId: "food", name: "อาหาร", defaultKey: "food" },
  { categoryId: "drinks", name: "เครื่องดื่ม", defaultKey: "drinks" },
  { categoryId: "stay", name: "ที่พัก", defaultKey: "stay" },
  { categoryId: "transport", name: "เดินทาง", defaultKey: "transport" },
  { categoryId: "activities", name: "กิจกรรม", defaultKey: "activities" },
  { categoryId: "other", name: "อื่นๆ", defaultKey: "other" },
];

const shares = (total: number, list: ExpenseMember[]) =>
  splitEqually(total, list.map((m) => m.memberId)).map(({ memberId, satang }) => ({ member: list.find((m) => m.memberId === memberId)!, satang }));

const ICE: Advance = {
  advanceId: "a1",
  title: "ค่าน้ำแข็ง",
  satang: 80_000,
  spentOn: "2027-04-04",
  category: CATEGORIES[1]!,
  paidBy: M.beam,
  recordedAt: "2027-04-04T09:12:00Z",
  isEdited: false,
  shares: shares(80_000, MEMBERS),
  chargedToAll: true,
  decision: { status: "pending" },
};
const decided = { decidedBy: M.prae, decidedAt: "2027-04-04T12:40:00Z" };
const STATES: Array<[string, Advance]> = [
  ["pending", ICE],
  ["approved", { ...ICE, advanceId: "a2", decision: { status: "approved", ...decided, paybacks: [] } }],
  [
    "partly paid back",
    {
      ...ICE,
      advanceId: "a3",
      decision: {
        status: "approved",
        ...decided,
        paybacks: [{ paybackId: "p1", satang: 50_000, paidOn: "2027-04-05", method: "transfer", recordedBy: M.prae }],
      },
    },
  ],
  [
    "paid back",
    {
      ...ICE,
      advanceId: "a4",
      decision: {
        status: "approved",
        ...decided,
        paybacks: [{ paybackId: "p2", satang: 80_000, paidOn: "2027-04-05", method: "cash", recordedBy: M.prae, note: "ให้ที่ร้านข้าวเช้า" }],
      },
    },
  ],
  [
    "rejected",
    {
      ...ICE,
      advanceId: "a5",
      decision: { status: "rejected", ...decided, reason: "ยังไม่เห็นใบเสร็จ แนบรูปใบเสร็จแล้วส่งให้อนุมัติอีกครั้งได้เลย" },
    },
  ],
];

const okAction: AdvanceFormAction = async () => {
  await wait(1200);
  return { ok: true, data: undefined };
};
const errorAction: AdvanceFormAction = async () => ({
  ok: false,
  error: "invalid",
  issues: [
    { path: "amount", code: "required" },
    { path: "title", code: "required" },
  ],
});
const forbiddenAction: AdvanceFormAction = async () => {
  await wait(500);
  return { ok: false, error: "forbidden" };
};
/** Someone edited it, decided it or paid some back after the sheet opened (`version` / `changed`). */
const changedAction: AdvanceFormAction = async () => {
  await wait(500);
  return { ok: false, error: "invalid", issues: [{ path: "version", code: "changed" }] };
};
const reasonAction: AdvanceFormAction = async (_s, formData) => {
  await wait(800);
  return String(formData.get("reason") ?? "").trim()
    ? { ok: true, data: undefined }
    : { ok: false, error: "invalid", issues: [{ path: "reason", code: "required" }] };
};
const payBackAction: AdvanceFormAction = async (_s, formData) => {
  await wait(800);
  const issues = [];
  if (!formData.get("method")) issues.push({ path: "method", code: "required" });
  if (String(formData.get("amount")) === "900") issues.push({ path: "amount", code: "too_big" });
  return issues.length ? { ok: false, error: "invalid", issues } : { ok: true, data: undefined };
};

type SheetState =
  | "new"
  | "new-creator-for-now"
  | "new-payer-holds-money"
  | "new-own-money"
  | "new-own-money-settling"
  | "new-switch"
  | "errors"
  | "edit-pending"
  | "edit-rejected"
  | "edit-approved"
  | "edit-forbidden"
  | "edit-changed"
  | "reject"
  | "reject-forbidden"
  | "reject-changed"
  | "pay-back"
  | "pay-back-part"
  | "delete-pending"
  | "delete-approved"
  | "delete-forbidden"
  | "delete-changed";

const LABELS: Record<SheetState, string> = {
  new: "New Advance, a Member: payer fixed to the viewer, approval line names แพร (คนถือเงิน)",
  "new-creator-for-now": "New Advance on a Trip with no Trip account yet: the Trip creator holds the money for now and approves it (ADR 0009 section 5)",
  "new-payer-holds-money": "New Advance by the Money holder, before the own-money path (what recordAdvance now refuses)",
  "new-own-money": "SUC-84 own-money cost by the Money holder: counts at once, take-back line before the Settlement",
  "new-own-money-settling": "SUC-84 own-money cost once the Settlement has started: paid back in the Settlement",
  "new-switch": "New Advance by the Trip creator: the ใครจ่าย switch first; it waits for the Money holder, never self-approved",
  errors: "Errors: summary and messages under the fields (submits on open)",
  "edit-pending": "Edit by the payer while pending",
  "edit-rejected": "Edit after a reject: the reason on top, saving sends it back",
  "edit-approved": "Edit by the Money holder after approval: Balances change at once",
  "edit-forbidden": "Edit by the payer, approved meanwhile: forbidden line (submits on open)",
  "edit-changed": "Edit, changed after the sheet opened: nothing saved, see the latest (submits on open)",
  reject: "Reject: quick picks, required reason, preview as บีม will see it",
  "reject-forbidden": "Reject, no longer theirs to decide: the Money holder role moved (submits on open)",
  "reject-changed": "Reject, the payer edited it after the sheet opened (submits on open)",
  "pay-back": "Pay back now (Money holder): ฿800 prefilled; type 900 to see too_big",
  "pay-back-part": "Pay back the rest after a part pay-back: ฿300 prefilled",
  "delete-pending": "Delete a pending Advance: nothing counted yet",
  "delete-approved": "Delete an approved one (Money holder): Balances change",
  "delete-forbidden": "Delete by the payer after approval (submits on open)",
  "delete-changed": "Delete, changed after the sheet opened: the footer leads to the latest (submits on open)",
};

const sheetHref = (state: SheetState) => `${HERE}?advance-sheet=${state}#advances`;

const formBase: Omit<AdvanceFormProps, "action"> = {
  tripId: "t1",
  payer: { ...M.beam, isViewer: true },
  members: MEMBERS,
  categories: CATEGORIES,
  defaultCategoryId: "drinks",
  today: TODAY,
  approvers: APPROVERS,
  closeHref: CLOSE,
  receiptSlot: (
    <p className="m-0 mt-4 border-2 border-dashed border-line p-3 text-small text-ink-muted" lang="en">
      receiptSlot (SUC-21)
    </p>
  ),
};
const ICE_INITIAL = { title: "ค่าน้ำแข็ง", satang: 80_000, spentOn: "2027-04-04", categoryId: "drinks", chargedTo: "all" as const };

/** Submits the open sheet's form, for the states that show a server answer. */
function useSubmitOnOpen(state: SheetState | null) {
  useEffect(() => {
    if (!state || !["errors", "edit-forbidden", "edit-changed", "reject-forbidden", "reject-changed", "delete-forbidden", "delete-changed"].includes(state)) return;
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
}

function SheetFromQuery() {
  const params = useSearchParams();
  const raw = params.get("advance-sheet");
  const state = raw && raw in LABELS ? (raw as SheetState) : null;
  useSubmitOnOpen(state);
  if (!state) return null;
  const viewerBeam = { ...M.beam, isViewer: true };
  switch (state) {
    case "new":
      return <AdvanceForm key={state} {...formBase} action={okAction} />;
    case "new-creator-for-now":
      return <AdvanceForm key={state} {...formBase} approvers={{ kind: "creatorForNow", name: "ต้น" }} action={okAction} />;
    case "new-payer-holds-money":
      return (
        <AdvanceForm key={state} {...formBase} payer={{ ...M.prae, isViewer: true }} approvers={{ kind: "payerHoldsMoney" }} poolExpenseHref={`${HERE}?expense-sheet=pool#expenses`} action={okAction} />
      );
    case "new-own-money":
    case "new-own-money-settling":
      return (
        <AdvanceForm
          key={state}
          {...formBase}
          payer={{ ...M.prae, isViewer: true }}
          approvers={{ kind: "payerHoldsMoney" }}
          poolExpenseHref={`${HERE}?expense-sheet=pool#expenses`}
          ownMoney={{ settlementStarted: state === "new-own-money-settling" }}
          action={okAction}
        />
      );
    case "new-switch":
      return (
        <AdvanceForm key={state} {...formBase} payer={{ ...M.ton, isViewer: true }} poolExpenseHref={`${HERE}?expense-sheet=pool#expenses`} action={okAction} />
      );
    case "errors":
      return <AdvanceForm key={state} {...formBase} action={errorAction} />;
    case "edit-pending":
      return <AdvanceForm key={state} {...formBase} initial={ICE_INITIAL} editing={{ status: "pending" }} action={okAction} />;
    case "edit-rejected":
      return (
        <AdvanceForm
          key={state}
          {...formBase}
          initial={ICE_INITIAL}
          editing={{ status: "rejected", decidedByName: "แพร", reason: "ยังไม่เห็นใบเสร็จ แนบรูปใบเสร็จแล้วส่งให้อนุมัติอีกครั้งได้เลย" }}
          action={okAction}
        />
      );
    case "edit-approved":
      return <AdvanceForm key={state} {...formBase} payer={M.beam} initial={ICE_INITIAL} editing={{ status: "approved" }} action={okAction} />;
    case "edit-forbidden":
    case "edit-changed":
      return (
        <AdvanceForm
          key={state}
          {...formBase}
          initial={ICE_INITIAL}
          editing={{ status: "pending" }}
          action={state === "edit-forbidden" ? forbiddenAction : changedAction}
        />
      );
    case "reject":
    case "reject-forbidden":
    case "reject-changed":
      return (
        <RejectAdvanceSheet
          key={state}
          tripId="t1"
          advance={ICE}
          deciderName="แพร"
          action={state === "reject" ? reasonAction : state === "reject-changed" ? changedAction : forbiddenAction}
          closeHref={CLOSE}
        />
      );
    case "pay-back":
    case "pay-back-part":
      return (
        <PayBackAdvanceSheet
          key={state}
          tripId="t1"
          advance={ICE}
          owedSatang={state === "pay-back" ? 80_000 : 30_000}
          today={TODAY}
          action={payBackAction}
          closeHref={CLOSE}
        />
      );
    case "delete-pending":
    case "delete-approved":
    case "delete-forbidden":
    case "delete-changed":
      return (
        <DeleteAdvanceSheet
          key={state}
          tripId="t1"
          advance={{ ...ICE, paidBy: state === "delete-pending" ? viewerBeam : M.beam }}
          counted={state === "delete-approved"}
          action={state === "delete-forbidden" ? forbiddenAction : state === "delete-changed" ? changedAction : okAction}
          closeHref={CLOSE}
        />
      );
  }
}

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
    <div className="border-2 border-dashed border-line px-3 pb-4" style={tripStyle("tomato")}>
      {children}
    </div>
  );
}

const toReview = (a: Advance, extra: Partial<AdvanceToReview> = {}): AdvanceToReview => ({
  advanceId: a.advanceId,
  title: a.title,
  satang: a.satang,
  categoryName: a.category.name,
  paidBy: a.paidBy,
  recordedAt: a.recordedAt,
  splitText: splitLine(a.shares.map((s) => ({ memberId: s.member.memberId, satang: s.satang }))),
  hasReceipt: true,
  ...extra,
});

const BOAT: Advance = {
  ...ICE,
  advanceId: "q2",
  title: "ค่าเรือข้ามเกาะไปกลับสำหรับทุกคนรวมค่าเสื้อชูชีพและค่าธรรมเนียมท่าเรือ",
  satang: 345_050,
  category: CATEGORIES[3]!,
  paidBy: LONG,
  recordedAt: "2027-04-05T03:05:00Z",
  shares: shares(345_050, [M.ton, M.guy, M.mind, LONG]),
  chargedToAll: false,
};
const QUEUE: AdvanceToReview[] = [
  toReview(ICE),
  toReview(BOAT, { hasReceipt: false }),
  toReview({ ...ICE, advanceId: "q3", title: "ค่าเช่าห่วงยาง", satang: 60_000, category: CATEGORIES[4]!, paidBy: M.fah }, { hasReceipt: false, receiptWaived: true }),
];

// The viewer's own Advances, newest first as the server sends them: the section puts the rejected
// one first, then the waiting one.
const MINE = [
  { ...ICE, advanceId: "m1", title: "ค่าน้ำแข็งกับน้ำดื่ม", state: "approved" as const },
  { ...ICE, advanceId: "m2", title: "ค่าเช่าห่วงยาง", satang: 60_000, state: "pending" as const },
  { ...ICE, advanceId: "m3", title: "ค่าที่จอดรถ", satang: 12_000, state: "rejected" as const },
  { ...ICE, advanceId: "m4", title: "ค่าน้ำมันรถ", satang: 150_000, state: "paidBack" as const },
].map((a) => ({ ...a, paidBy: { ...M.beam, isViewer: true }, shareCount: a.shares.length }));

const reviewHref = (advanceId: string) => `${HERE}?advance-sheet=reject&advance=${advanceId}#advances`;

// The Pool log around a pay-back: money in, a Pool expense, then the pay-back (money out).
const POOL_LOG: PoolLogEntry[] = [
  {
    kind: "advancePayback",
    entryId: "pb1",
    at: "2027-04-05T02:30:00Z",
    satang: 80_000,
    advanceId: "a4",
    member: M.beam,
    title: "ค่าน้ำแข็ง",
    method: "transfer",
    href: CLOSE,
  },
  {
    kind: "advancePayback",
    entryId: "pb2",
    at: "2027-04-05T01:10:00Z",
    satang: 50_000,
    advanceId: "a3",
    member: { ...M.fah, isViewer: true },
    title: "ค่าเช่าห่วงยาง",
    method: "cash",
    isEdited: true,
    href: CLOSE,
  },
  {
    kind: "poolExpense",
    entryId: "x1",
    at: "2027-04-04T05:40:00Z",
    satang: 594_000,
    expenseId: "x1",
    title: "ข้าวเย็นริมทะเล",
    category: CATEGORIES[0]!,
    shareCount: 6,
    isAdvance: false,
  },
  {
    kind: "collectionPayment",
    entryId: "c1",
    at: "2027-04-03T02:00:00Z",
    satang: 1_000_000,
    member: M.guy,
    collection: { collectionId: "c1", collectionNumber: 1, name: "เก็บเงินรอบที่ 1" },
    via: "slip",
    confirmedByName: "แพร",
  },
];

const TOASTS: Array<[string, string]> = [
  ["sent", getStrings().advances.toast.sent],
  ["approved", format(getStrings().advances.toast.approved, { name: "บีม", amount: formatBaht(80_000) })],
  ["rejected", format(getStrings().advances.toast.rejected, { name: "บีม" })],
  ["paid back", format(getStrings().advances.toast.paidBack, { name: "บีม", amount: formatBaht(80_000) })],
  ["deleted", getStrings().advances.toast.deleted],
];

export function AdvancesDemos() {
  const t = getStrings();
  const [toast, setToast] = useState<{ turn: number; message: string } | null>(null);
  const show = (message: string) => setToast((last) => ({ turn: (last?.turn ?? 0) + 1, message }));
  const approve: AdvanceFormAction = async () => {
    await wait(900);
    show(TOASTS[1]![1]);
    return { ok: true, data: undefined };
  };
  const approveNeedsReceipt: AdvanceFormAction = async () => {
    await wait(700);
    return { ok: false, error: "invalid", issues: [{ path: "receipt", code: "receipt-required" }] };
  };
  const approveFails: AdvanceFormAction = async () => {
    await wait(700);
    return { ok: false, error: "forbidden" };
  };

  return (
    <>
      <State label="Sheets (open from the query)">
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

      <State label="ใครจ่าย switch, as S11 shows it to the Trip creator and the Money holder (in the paidBySlot)">
        <PaidBySwitch current="pool" otherHref={sheetHref("new-switch")} />
      </State>

      <State label="Trip home, สำรองจ่ายของฉัน: the payer's own, most in need first (rejected, then waiting), 3 shown, ดูทั้งหมด while there are more; the way in to record one">
        <Screen>
          <MyAdvancesSection
            rows={MINE}
            hrefFor={() => CLOSE}
            listHref={`${HERE}#advances`}
            addHref={sheetHref("new")}
          />
        </Screen>
      </State>

      <State label="Trip home, สำรองจ่ายของฉัน with none yet: one line on what it is, and บันทึกสำรองจ่าย (every Member sees this)">
        <Screen>
          <MyAdvancesSection rows={[]} hrefFor={() => CLOSE} addHref={sheetHref("new")} />
        </Screen>
      </State>

      <State label="The full list behind ดูทั้งหมด (same order)">
        <Screen>
          <MyAdvancesScreen rows={MINE} hrefFor={() => CLOSE} backHref={CLOSE} addHref={sheetHref("new")} />
        </Screen>
      </State>

      <State label="Trip home รออนุมัติ button, by what is waiting: Slips only, Advances only, both">
        <ul className="m-0 grid list-none gap-2 p-0">
          {([[2, 0], [0, 1], [2, 1]] as const).map(([slips, advances]) => (
            <li key={`${slips}-${advances}`} className="flex flex-wrap items-center gap-3">
              <span className={buttonVariants({ size: "sm" })}>{approvalsReviewLabel(getStrings().approvals, slips, advances)}</span>
              <span className="text-small text-ink-muted" lang="en">
                {slips} Slips, {advances} Advances
              </span>
            </li>
          ))}
        </ul>
      </State>

      <State label="Rows, every state (Trip home recent expenses, a Member's list); the last has a long name and title">
        <Screen>
          <List>
            {STATES.map(([label, a]) => (
              <AdvanceRow
                key={label}
                href={CLOSE}
                advance={{ ...a, shareCount: a.shares.length, state: advanceState(a), paidBy: label === "pending" ? { ...a.paidBy, isViewer: true } : a.paidBy }}
              />
            ))}
            <AdvanceRow href={CLOSE} advance={{ ...BOAT, shareCount: 4, state: "pending" }} />
          </List>
        </Screen>
      </State>

      <State label="S14: the Slips section as today, then the new Advances section. Approve works (shows the toast); reject opens the sheet. The second card has no Receipt and a long Latin name.">
        <Screen>
          <TopBar as="h2" title={t.approvals.title} backHref={CLOSE} />
          <Section title={format(t.approvals.slips, { count: 0 })}>
            <p className="m-0 mt-1.5 text-small text-ink-muted" lang="en">
              (Slip cards as in the Approvals block)
            </p>
          </Section>
          <AdvanceQueue
            tripId="t1"
            advances={QUEUE}
            today={TODAY}
            canDecide
            hrefFor={() => CLOSE}
            approveActionFor={(id) => (id === "q3" ? approveFails : approve)}
            rejectHrefFor={reviewHref}
          />
          <p className="m-0 mt-2 text-small text-ink-muted" lang="en">
            The second card has no Receipt and no waiver: approve gives way to what it needs, reject still works. The third has a waiver;
            its approve returns forbidden (the Money holder role moved meanwhile).
          </p>
        </Screen>
      </State>

      <State label="S14 while a new Money holder is asked: cards without actions">
        <Screen>
          <Banner variant="info" title={t.approvals.holderChangingTitle} body={t.approvals.holderChangingBody} className="mt-2 mb-4" />
          <AdvanceQueue tripId="t1" advances={QUEUE.slice(0, 1)} today={TODAY} canDecide={false} hrefFor={() => CLOSE} approveActionFor={() => approve} rejectHrefFor={reviewHref} />
        </Screen>
      </State>

      {STATES.map(([label, a]) => {
        const isPending = a.decision.status === "pending";
        const isRejected = a.decision.status === "rejected";
        const owed = advanceState(a) === "approved" || advanceState(a) === "partlyPaidBack";
        return (
          <State key={label} label={`Detail: ${label}. ${detailNote(label)}`}>
            <Screen>
              <AdvanceDetail
                tripId="t1"
                advance={isPending || isRejected ? { ...a, paidBy: { ...a.paidBy, isViewer: label === "rejected" } } : a}
                approvers={APPROVERS}
                decide={isPending ? { approveAction: approve, rejectHref: sheetHref("reject"), hasReceiptOrWaiver: true } : undefined}
                payBackHref={owed ? sheetHref(label === "approved" ? "pay-back" : "pay-back-part") : undefined}
                manage={
                  label === "paid back"
                    ? { editHref: sheetHref("edit-approved") }
                    : isRejected
                      ? { editHref: sheetHref("edit-rejected"), deleteHref: sheetHref("delete-pending") }
                      : { editHref: sheetHref(isPending ? "edit-pending" : "edit-approved"), deleteHref: sheetHref(isPending ? "delete-pending" : "delete-approved") }
                }
                historyHref={`${HERE}/pool-log/history`}
                backHref={CLOSE}
                receiptSlot={
                  <p className="m-0 mt-4 border-2 border-dashed border-line p-3 text-small text-ink-muted" lang="en">
                    receiptSlot (SUC-21)
                  </p>
                }
              />
            </Screen>
          </State>
        );
      })}

      <State label="Detail, pending with no Receipt and no waiver, Money holder view: approve waits for the Receipt; the server's receipt-required answer is read out the same way">
        <Screen>
          <AdvanceDetail
            tripId="t1"
            advance={{ ...ICE, decision: { status: "pending" } }}
            approvers={APPROVERS}
            decide={{ approveAction: approve, rejectHref: sheetHref("reject"), hasReceiptOrWaiver: false }}
            historyHref={`${HERE}/pool-log/history`}
            backHref={CLOSE}
          />
        </Screen>
      </State>

      <State label="Detail, approve refused by the server: the Receipt was removed meanwhile (receipt-required)">
        <Screen>
          <AdvanceDetail
            tripId="t1"
            advance={{ ...ICE, decision: { status: "pending" } }}
            approvers={APPROVERS}
            decide={{ approveAction: approveNeedsReceipt, rejectHref: sheetHref("reject"), hasReceiptOrWaiver: true }}
            historyHref={`${HERE}/pool-log/history`}
            backHref={CLOSE}
          />
        </Screen>
      </State>

      <State label="Detail, approve refused because the Advance changed after the screen opened (version / changed): โหลดข้อมูลล่าสุด reloads in place">
        <Screen>
          <AdvanceDetail
            tripId="t1"
            advance={{ ...ICE, decision: { status: "pending" } }}
            approvers={APPROVERS}
            decide={{ approveAction: changedAction, rejectHref: sheetHref("reject"), hasReceiptOrWaiver: true }}
            historyHref={`${HERE}/pool-log/history`}
            backHref={CLOSE}
          />
        </Screen>
      </State>

      <State label="Detail, the payer's own pending one when they hold the Trip's money: nobody can approve it">
        <Screen>
          <AdvanceDetail
            tripId="t1"
            advance={{ ...ICE, paidBy: { ...M.prae, isViewer: true }, decision: { status: "pending" } }}
            approvers={{ kind: "payerHoldsMoney" }}
            manage={{ editHref: sheetHref("edit-pending"), deleteHref: sheetHref("delete-pending") }}
            historyHref={`${HERE}/pool-log/history`}
            backHref={CLOSE}
          />
        </Screen>
      </State>

      <State label="Detail, the Trip creator reading a pending one whose payer holds the Trip's money: no approve, no reject">
        <Screen>
          <AdvanceDetail
            tripId="t1"
            advance={{ ...ICE, paidBy: M.prae, decision: { status: "pending" } }}
            approvers={{ kind: "payerHoldsMoney" }}
            historyHref={`${HERE}/pool-log/history`}
            backHref={CLOSE}
          />
        </Screen>
      </State>

      <State label="Detail, a pending one on a Trip with no Trip account yet: the Trip creator holds the money for now">
        <Screen>
          <AdvanceDetail
            tripId="t1"
            advance={{ ...ICE, decision: { status: "pending" } }}
            approvers={{ kind: "creatorForNow", name: "ต้น" }}
            historyHref={`${HERE}/pool-log/history`}
            backHref={CLOSE}
          />
        </Screen>
      </State>

      <State label="SUC-84 Detail, an own-money cost with no Receipt, as another Member sees it: counted, no approver, and plainly no Receipt">
        <Screen>
          <AdvanceDetail
            tripId="t1"
            advance={{ ...ICE, paidBy: M.prae, ownMoney: true, hasNoReceipt: true, decision: { status: "approved", decidedBy: M.prae, decidedAt: ICE.recordedAt, paybacks: [] } }}
            approvers={{ kind: "payerHoldsMoney" }}
            lockedLine="แก้หรือลบได้เฉพาะแพรที่ถือเงินของทริปอยู่"
            historyHref={`${HERE}/pool-log/history`}
            backHref={CLOSE}
          />
        </Screen>
      </State>

      <State label="SUC-84 Detail, the same one as its payer sees it (can edit and delete it)">
        <Screen>
          <AdvanceDetail
            tripId="t1"
            advance={{ ...ICE, paidBy: { ...M.prae, isViewer: true }, ownMoney: true, hasNoReceipt: true, decision: { status: "approved", decidedBy: M.prae, decidedAt: ICE.recordedAt, paybacks: [] } }}
            approvers={{ kind: "payerHoldsMoney" }}
            manage={{ editHref: "#edit", deleteHref: "#delete" }}
            historyHref={`${HERE}/pool-log/history`}
            backHref={CLOSE}
          />
        </Screen>
      </State>

      <State label="Detail, plain Member view of a pending one: no decide, no manage">
        <Screen>
          <AdvanceDetail tripId="t1" advance={{ ...BOAT, decision: { status: "pending" } }} approvers={APPROVERS} historyHref={`${HERE}/pool-log/history`} backHref={CLOSE} />
        </Screen>
      </State>

      <State label="Pool log: an early pay-back is money out on the day it was paid (the approved Advance itself is no row); the second is the viewer's, edited">
        <Screen>
          <PoolLogList entries={POOL_LOG} />
        </Screen>
      </State>

      <State label="Toasts after a redirect (the page reads names and amounts from the records)">
        <div className="flex flex-wrap gap-2">
          {TOASTS.map(([label, message]) => (
            <Button key={label} variant="secondary" size="sm" lang="en" onClick={() => show(message)}>
              {label}
            </Button>
          ))}
        </div>
      </State>

      {toast ? <SavedToast key={toast.turn} message={toast.message} clearHref={CLOSE} /> : null}
      <Suspense>
        <SheetFromQuery />
      </Suspense>
    </>
  );
}

function detailNote(label: string): string {
  switch (label) {
    case "pending":
      return "Money holder view: approve here or reject with a reason; manage links.";
    case "approved":
      return "Money holder view: the Pool wallet owes บีม ฿800, pay back now.";
    case "partly paid back":
      return "฿500 paid back, ฿300 still owed.";
    case "paid back":
      return "Paid back in full; delete is gone (money has moved).";
    default:
      return "The payer's own view: the reason, edit and resend, or delete.";
  }
}
