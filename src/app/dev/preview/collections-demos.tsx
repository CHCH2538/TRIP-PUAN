"use client";

// SUC-10 Collections screens for the design system preview (dev only): S07 and S08 states.
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Share } from "lucide-react";
import { Button } from "@/components/tp/button";
import { Toast } from "@/components/tp/toast";
import { TopBar } from "@/components/tp/top-bar";
import { buttonVariants } from "@/components/tp/button-variants";
import { tripStyle } from "@/components/tp/trip-style";
import type { FormAction } from "@/app/(app)/trips/[tripId]/collections/_components/types";
import { NewCollectionForm } from "@/app/(app)/trips/[tripId]/collections/new/_components/new-collection-form";
import { CollectionDetail, openerId } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/collection-detail";
import { RecordPaymentSheet } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/record-payment-sheet";
import { EditCollectionSheet } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/edit-collection-sheet";
import {
  LowerCollectionSheet,
  type LowerAction,
  type LowerSheetMember,
} from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/lower-collection-sheet";
import { DeleteCollectionSheet } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/delete-collection-sheet";
import { SavedToast } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/saved-toast";
import { PayBar } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/pay-bar";
import type {
  CollectionMemberRow,
  CollectionSummary,
} from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/types";
import { formatBaht } from "@/domain/money";
import { cn } from "@/lib/utils";
import { format, getStrings, locales, type Locale } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { MEMBERS } from "./fixtures";

const PEOPLE = MEMBERS.map((displayName, i) => ({ memberId: `m${i + 1}`, displayName }));
const HERE = "/dev/preview";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const saveAction: FormAction = async () => {
  await wait(1500);
  return { ok: true, data: undefined };
};
const errorAction: FormAction = async () => ({
  ok: false,
  error: "invalid",
  issues: [
    { path: "amount", code: "too_small" },
    { path: "dueDate", code: "past" },
  ],
});

/** Types into a controlled input the way a person would, so React sees the change. */
function fill(input: HTMLInputElement | null | undefined, value: string) {
  if (!input) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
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

function NewCollectionDemo({ mode }: { mode: "empty" | "typed" | "errors" }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const root = ref.current;
    if (!root || done.current || mode === "empty") return;
    done.current = true;
    const field = (name: string) => root.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    if (mode === "typed") {
      fill(field("amount"), "10,000");
      root.querySelector<HTMLButtonElement>("button[aria-expanded]")?.click();
      fill(root.querySelectorAll<HTMLInputElement>("li input")[4], "5,000");
    } else {
      fill(field("amount"), "0");
      fill(field("dueDate"), "2026-12-02");
      setTimeout(() => root.querySelector("form")?.requestSubmit(), 300);
    }
  }, [mode]);
  return (
    <div ref={ref} className="border-2 border-dashed border-line p-3">
      <NewCollectionForm
        members={PEOPLE}
        collectionNumber={1}
        defaultDueDate="2027-01-15"
        action={mode === "errors" ? errorAction : saveAction}
      />
    </div>
  );
}

const summary: CollectionSummary = {
  collectionId: "c1",
  collectionNumber: 1,
  name: "เก็บเงินรอบที่ 1",
  dueDate: "2027-01-15",
  isOverdue: false,
  collectedSatang: 4_200_000,
  totalSatang: 6_000_000,
  paidCount: 4,
  memberCount: 6,
};

const at = (day: string) => `${day}T05:00:00Z`;
const owes = (memberId: string, displayName: string): CollectionMemberRow => ({
  memberId,
  displayName,
  status: "unpaid",
  owedSatang: 1_000_000,
  paidSatang: 0,
  remainingSatang: 1_000_000,
});
const paid = (memberId: string, displayName: string, day: string, extra: Partial<CollectionMemberRow> = {}): CollectionMemberRow => ({
  ...owes(memberId, displayName),
  status: "paid",
  paidSatang: 1_000_000,
  remainingSatang: 0,
  paidVia: "slip",
  confirmedAt: at(day),
  ...extra,
});

// Trip order: ต้น, กาย, นุ่น, มิ้นท์, บอม, แพร. The component sorts.
const MEMBER_VIEW: CollectionMemberRow[] = [
  paid("m1", "ต้น", "2027-01-03"),
  owes("m2", "กาย"),
  { ...owes("m3", "นุ่น"), isViewer: true },
  paid("m4", "มิ้นท์", "2027-01-03"),
  paid("m5", "บอม", "2027-01-05", { paidSatang: 1_200_000 }),
  paid("m6", "แพร", "2027-01-03", { paidVia: "manual", method: "cash", recordedByName: "แพร", isMoneyHolder: true }),
];

const HOLDER_VIEW: CollectionMemberRow[] = [
  paid("m1", "ต้น", "2027-01-03"),
  owes("m2", "กาย"),
  owes("m3", "นุ่น"),
  { ...owes("m4", "มิ้นท์"), status: "waiting" },
  paid("m5", "บอม", "2027-01-05"),
  paid("m6", "แพร", "2027-01-03", { isViewer: true, isMoneyHolder: true }),
  { ...owes("m7", "ชิน"), status: "exempt", owedSatang: 0, remainingSatang: 0 },
];

const RECORDED_VIEW: CollectionMemberRow[] = HOLDER_VIEW.map((m) =>
  m.memberId === "m2"
    ? {
        ...m,
        status: "partial",
        paidSatang: 500_000,
        remainingSatang: 500_000,
        paidVia: "manual",
        method: "cash",
        recordedByName: "แพร",
        confirmedAt: at("2027-01-16"),
      }
    : m,
);

const recordHref = (memberId: string) => `${HERE}?record=${memberId}#collections`;
/** The recorded view: กาย is part paid, so the sheet starts at what is left. */
const recordRestHref = (memberId: string) => `${HERE}?record=${memberId}&view=recorded#collections`;

// S08 manage: the edit, lower and delete sheets open from `?collection-sheet=`, as `?edit=1` / `?lower=1` /
// `?delete=1` will. `&lang=en` shows a sheet in English (SUC-106).
type ManageSheet = "edit" | "edit-holder" | "edit-settling" | "edit-errors" | "lower-all" | "lower-one" | "lower-err" | "lower-settling" | "delete" | "delete-forbidden";
const sheetHref = (sheet: ManageSheet, lang?: Locale) => `${HERE}?collection-sheet=${sheet}${lang ? `&lang=${lang}` : ""}#collections`;
const MANAGE = { editHref: sheetHref("edit"), deleteHref: sheetHref("delete") };

// SUC-106: ฿4,000 each over seven Members. ต้น, นุ่น and แพร paid it all, กาย part, บอม nothing, ชิน is exempt and
// มิว has left and still owes. Example names only.
const LOWER_MEMBERS: LowerSheetMember[] = [
  { memberId: "m1", displayName: "ต้น", owedSatang: 400_000, paidSatang: 400_000 },
  { memberId: "m2", displayName: "บอม", owedSatang: 400_000, paidSatang: 0 },
  { memberId: "m3", displayName: "กาย", owedSatang: 400_000, paidSatang: 100_000 },
  { memberId: "m4", displayName: "นุ่น", owedSatang: 400_000, paidSatang: 400_000 },
  { memberId: "m5", displayName: "แพร", owedSatang: 400_000, paidSatang: 400_000 },
  { memberId: "m6", displayName: "ชิน", owedSatang: 0, paidSatang: 0 },
  { memberId: "m7", displayName: "มิว", owedSatang: 400_000, paidSatang: 0, isLeft: true },
];
const lowerAction: LowerAction = async () => {
  await wait(1500);
  return { ok: true };
};
const settlementStartedAction: LowerAction = async () => ({ ok: false, error: "settlement_started" });

const editErrorAction: FormAction = async () => ({
  ok: false,
  error: "invalid",
  issues: [
    { path: "name", code: "too_long" },
    { path: "dueDate", code: "past" },
  ],
});
const forbiddenAction: FormAction = async () => {
  await wait(600);
  return { ok: false, error: "forbidden" };
};

/** Opens a manage sheet from the query. The error states submit once on open, to show the result. */
function ManageFromQuery() {
  const params = useSearchParams();
  const sheet = params.get("collection-sheet") as ManageSheet | null;
  const lang: Locale = params.get("lang") === "en" ? "en" : "th";
  useEffect(() => {
    if (sheet !== "edit-errors" && sheet !== "delete-forbidden" && !sheet?.startsWith("lower-")) return;
    // SUC-106: the lower sheet is filled in the way a person would, so each state shows. Radios are clicked in
    // turn: scope "one person" (2nd), then ต้น (the first of the people), and the amount is typed last.
    const dialog = () => document.querySelector<HTMLElement>("[role=dialog]");
    const amount = () => dialog()?.querySelector<HTMLInputElement>('input[name="amount"]');
    const radios = () => [...(dialog()?.querySelectorAll<HTMLElement>("[role=radio]") ?? [])];
    const timers: number[] = [];
    const later = (ms: number, run: () => void) => timers.push(window.setTimeout(run, ms));
    if (sheet === "lower-all") later(300, () => fill(amount(), "3,000"));
    if (sheet === "lower-one") {
      later(300, () => radios()[1]?.click());
      later(500, () => radios()[2]?.click());
      later(700, () => fill(amount(), "1,000"));
    }
    if (sheet === "lower-err") {
      later(300, () => fill(amount(), "4,500"));
      later(600, () => dialog()?.querySelector("form")?.requestSubmit());
    }
    if (sheet === "lower-settling") {
      later(300, () => fill(amount(), "3,000"));
      later(600, () => dialog()?.querySelector("form")?.requestSubmit());
    }
    if (sheet === "edit-errors" || sheet === "delete-forbidden") later(400, () => dialog()?.querySelector("form")?.requestSubmit());
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [sheet]);
  const closeHref = `${HERE}#collections`;
  const collection = { collectionId: "c2", collectionNumber: 2, name: null, dueDate: "2027-03-01" };
  let shown: ReactNode = null;
  if (sheet === "edit" || sheet === "edit-holder" || sheet === "edit-settling" || sheet === "edit-errors") {
    shown = (
      <EditCollectionSheet
        key={sheet}
        collection={sheet === "edit-errors" ? { ...collection, name: "ค่าที่พักกับค่าเรือข้ามเกาะ รอบสอง" } : collection}
        today="2027-01-16"
        action={sheet === "edit-errors" ? editErrorAction : saveAction}
        closeHref={closeHref}
        openerId={openerId.edit}
        amountsLock={sheet === "edit-settling" ? "settling" : sheet === "edit-holder" || sheet === "edit-errors" ? "holder" : "creator"}
      />
    );
  } else if (sheet === "lower-all" || sheet === "lower-one" || sheet === "lower-err" || sheet === "lower-settling") {
    shown = (
      <LowerCollectionSheet
        key={`${sheet}-${lang}`}
        collection={{ name: "ค่าที่พักเกาะล้าน", amountSatang: 400_000 }}
        members={LOWER_MEMBERS}
        action={sheet === "lower-settling" ? settlementStartedAction : lowerAction}
        closeHref={closeHref}
        openerId={openerId.lower}
      />
    );
  } else if (sheet === "delete" || sheet === "delete-forbidden") {
    shown = (
      <DeleteCollectionSheet
        key={sheet}
        collection={collection}
        action={sheet === "delete" ? saveAction : forbiddenAction}
        closeHref={closeHref}
        openerId={openerId.delete}
      />
    );
  }
  return shown ? (
    <StringsProvider locale={lang} strings={locales[lang]}>
      {shown}
    </StringsProvider>
  ) : null;
}

const LOWERED_VIEW: CollectionMemberRow[] = [
  paid("m1", "ต้น", "2027-01-03", { paidSatang: 1_100_000 }),
  { ...owes("m2", "ชิน"), status: "exempt", owedSatang: 0, paidSatang: 1_000_000, remainingSatang: 0 },
  { ...owes("m3", "กาย"), isViewer: true },
  paid("m4", "นุ่น", "2027-01-04"),
];

/** SUC-106: S08 for the Trip creator in one language, with the toast the page shows after a lowering. */
function LoweredScreen({ lang }: { lang: Locale }) {
  const t = locales[lang].collections;
  return (
    <StringsProvider locale={lang} strings={locales[lang]}>
      <div lang={lang}>
        <Screen>
          <CollectionDetail
            summary={{ ...summary, collectedSatang: 2_100_000, paidCount: 2, memberCount: 3, totalSatang: 3_000_000 }}
            members={LOWERED_VIEW}
            canRecord
            recordHref={recordHref}
            manage={{ ...MANAGE, lowerHref: sheetHref("lower-all", lang) }}
          />
          <Toast atBottom={false} className="mt-4" message={format(t.lower.done.all, { new: formatBaht(1_000_000) })} />
        </Screen>
      </div>
    </StringsProvider>
  );
}

/** Each press shows a SavedToast again (it clears itself, then replaces the URL). */
function ToastTrigger({ label, children }: { label: string; children: (key: number) => ReactNode }) {
  const [turn, setTurn] = useState(0);
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setTurn(turn + 1)}>
        {label}
      </Button>
      {turn > 0 ? children(turn) : null}
    </>
  );
}

/** A stand-in for dev's LIFF ShareToGroupButton: each press shows the next result's toast. */
function ShareDemo() {
  const results = ["ส่งเข้ากลุ่มแล้ว", "ยังไม่ได้แชร์ กดแชร์ได้อีกครั้ง", "แชร์จากตรงนี้ไม่ได้ เปิดในแอป LINE แล้วลองใหม่"];
  const [turn, setTurn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <>
      <Button
        variant="line"
        block
        icon={Share}
        busy={busy}
        busyLabel="กำลังเปิด LINE…"
        onClick={async () => {
          setBusy(true);
          await wait(800);
          setBusy(false);
          setMessage(results[turn % results.length] ?? "");
          setTurn(turn + 1);
        }}
      >
        แชร์ในกลุ่ม
      </Button>
      <Toast message={message} onDismiss={() => setMessage("")} />
    </>
  );
}

/** One S08 screen: the page's TopBar over the component, on the Trip's colour. */
function Screen({ children }: { children: ReactNode }) {
  return (
    <div className="border-2 border-dashed border-line px-3 pb-4" style={tripStyle("tomato")}>
      <TopBar as="h2" title={summary.name} backHref="#collections" />
      {children}
    </div>
  );
}

// A LINE display name with no spaces: it must wrap, not run under the pill (B-4).
const LONG_NAME_VIEW: CollectionMemberRow[] = [
  { ...owes("m1", "Phatcharaphonworawongsakul"), isViewer: true },
  ...MEMBER_VIEW.slice(1).map((m) => ({ ...m, isViewer: false })),
];

/**
 * S08 as the real page renders it: no tripStyle() wrapper, so the hero must take the Trip's colour
 * from its `theme` prop (B-3). If this hero turns plain, the page lost its colour too.
 */
function RealPageScreen() {
  return (
    <div className="flex flex-col border-2 border-dashed border-line px-3">
      <TopBar as="h2" title={summary.name} backHref="#collections" />
      <CollectionDetail theme="mint" summary={summary} members={LONG_NAME_VIEW} canRecord={false} hasPayBar />
      <PayBar className="-mx-3 px-3">
        <Link href="#collections" className={buttonVariants({ block: true })}>
          {format(getStrings().collections.detail.pay, { amount: formatBaht(1_000_000) })}
        </Link>
      </PayBar>
    </div>
  );
}

/** Opens the record sheet from `?record=<memberId>`, the way a route or query would. */
function RecordFromQuery() {
  const params = useSearchParams();
  const memberId = params.get("record");
  const rows = params.get("view") === "recorded" ? RECORDED_VIEW : HOLDER_VIEW;
  const member = rows.find((m) => m.memberId === memberId);
  if (!member) return null;
  return (
    <RecordPaymentSheet
      key={`${member.memberId}-${member.status}`}
      member={member}
      owedSatang={member.remainingSatang}
      today="2027-01-16"
      action={saveAction}
      closeHref={`${HERE}#collections`}
      openerId={openerId.record(member.memberId)}
      holderName="แพร"
      requestKey="00000000-0000-4000-8000-000000000000"
    />
  );
}

export function CollectionsDemos() {
  const t = getStrings().collections;
  return (
    <>
      <State label="S07 empty: total appears as you type; ปรับยอดรายคน is collapsed">
        <NewCollectionDemo mode="empty" />
      </State>
      <State label="S07 typed: ฿10,000 each, บอม changed to ฿5,000 (only amount.m5 is sent)">
        <NewCollectionDemo mode="typed" />
      </State>
      <State label="S07 errors: summary banner plus each message under its field">
        <NewCollectionDemo mode="errors" />
      </State>

      <State label="S08 member view: unpaid first; บอม overpaid">
        <Screen>
          <CollectionDetail summary={summary} members={MEMBER_VIEW} canRecord={false} />
        </Screen>
      </State>
      <State label="S08 real page: no Trip-colour wrapper (theme prop, mint); a long Latin name wraps; จ่าย pinned to the bottom">
        <RealPageScreen />
      </State>
      <State label="S08 overdue (2 days)">
        <Screen>
          <CollectionDetail summary={{ ...summary, isOverdue: true, overdueDays: 2 }} members={MEMBER_VIEW} canRecord={false} />
        </Screen>
      </State>
      <State label="S08 holder: บันทึกเอง on unpaid rows (opens the record sheet); waiting; exempt last">
        <Screen>
          <CollectionDetail
            summary={{ ...summary, collectedSatang: 4_000_000, paidCount: 3 }}
            members={HOLDER_VIEW}
            canRecord
            recordHref={recordHref}
          />
        </Screen>
      </State>
      <State label="S08 created: share prompt around dev's share button (press it for each toast)">
        <Screen>
          <CollectionDetail
            summary={{ ...summary, collectedSatang: 0, paidCount: 0 }}
            members={PEOPLE.map((p) => owes(p.memberId, p.displayName))}
            canRecord
            recordHref={recordHref}
            justCreated
            shareSlot={<ShareDemo />}
          />
        </Screen>
      </State>
      <State label="S08 recorded: กาย part paid by hand, with the toast the page shows after saving">
        <Screen>
          <CollectionDetail
            summary={{ ...summary, collectedSatang: 4_500_000, paidCount: 3 }}
            members={RECORDED_VIEW}
            canRecord
            recordHref={recordRestHref}
          />
          <Toast
            atBottom={false}
            className="mt-4"
            message={format(t.record.doneLeft, { name: "กาย", amount: formatBaht(500_000), left: formatBaht(500_000) })}
          />
        </Screen>
      </State>

      <State label="S08 manage, as the Trip creator: nobody has paid, so delete is a link (edit and delete open sheets)">
        <Screen>
          <CollectionDetail
            summary={{ ...summary, collectionId: "c2", collectionNumber: 2, name: "เก็บเงินรอบที่ 2", dueDate: "2027-03-01", collectedSatang: 0, paidCount: 0 }}
            members={PEOPLE.map((p) => owes(p.memberId, p.displayName))}
            canRecord
            recordHref={recordHref}
            manage={MANAGE}
          />
        </Screen>
      </State>
      <State label="S08 manage, delete disabled: someone has paid or sent a Slip">
        <Screen>
          <CollectionDetail
            summary={{ ...summary, collectedSatang: 4_000_000, paidCount: 3 }}
            members={HOLDER_VIEW}
            canRecord
            recordHref={recordHref}
            manage={{ editHref: MANAGE.editHref }}
          />
        </Screen>
      </State>
      <State label="S08 manage sheets (open from the query, as ?edit=1 and ?delete=1 will). edit: the lock line for the creator; edit-holder, edit-settling: the other two (SUC-106)">
        <div className="flex flex-wrap gap-2">
          {(["edit", "edit-holder", "edit-settling", "edit-errors", "delete", "delete-forbidden"] as const).map((sheet) => (
            <Link key={sheet} href={sheetHref(sheet)} scroll={false} className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}>
              {sheet}
            </Link>
          ))}
        </div>
      </State>
      <State label="SUC-106 lower-amount sheet (?lower=1): everyone with its live summary, one Member (ต้น paid, so paid more), the not-lower error, and the Settlement-started banner. th and en">
        <div className="flex flex-wrap gap-2">
          {(["th", "en"] as const).flatMap((lang) =>
            (["lower-all", "lower-one", "lower-err", "lower-settling"] as const).map((sheet) => (
              <Link
                key={`${sheet}-${lang}`}
                href={sheetHref(sheet, lang)}
                scroll={false}
                className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
              >
                {sheet} {lang}
              </Link>
            )),
          )}
        </div>
      </State>
      <State label="SUC-106 S08 as the Trip creator: the lower row, a paid row with Paid more, an exempt row lowered to ฿0 after paying, and the toast after saving. th and en">
        <div className="grid gap-4">
          {(["th", "en"] as const).map((lang) => (
            <LoweredScreen key={lang} lang={lang} />
          ))}
        </div>
      </State>
      <State label="SavedToast: S08 after recording by hand (record.doneLeft), then the query is cleared">
        <ToastTrigger label="บันทึกกายจ่าย ฿5,000">
          {(turn) => (
            <div className="mt-3">
              <Screen>
                <CollectionDetail
                  key={turn}
                  summary={{ ...summary, collectedSatang: 4_500_000, paidCount: 3 }}
                  members={[]}
                  canRecord={false}
                  recordedToast={{ displayName: "กาย", amountSatang: 500_000, remainingSatang: 500_000 }}
                />
              </Screen>
            </div>
          )}
        </ToastTrigger>
      </State>
      <State label="SavedToast: Trip home after a delete (?deleted=2)">
        <ToastTrigger label="ลบเก็บเงินรอบที่ 2">
          {(turn) => (
            <SavedToast key={turn} message={format(t.deleted, { number: 2 })} clearHref={`${HERE}#collections`} aboveTabBar />
          )}
        </ToastTrigger>
      </State>

      <Suspense>
        <RecordFromQuery />
        <ManageFromQuery />
      </Suspense>
    </>
  );
}
