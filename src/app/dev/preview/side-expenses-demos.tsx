"use client";

// SUC-23 Side expenses for the design system preview (dev only): the list screen, the Trip home
// section, the detail, and the form and delete sheets. The sheets open from `?side-sheet=<state>`,
// as the real routes will open them. Example names only.
import { Suspense, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { buttonVariants } from "@/components/tp/button-variants";
import { tripStyle } from "@/components/tp/trip-style";
import { splitEqually } from "@/domain/split";
import { cn } from "@/lib/utils";
import { DeleteSideExpenseSheet } from "@/app/(app)/trips/[tripId]/side-expenses/_components/delete-side-expense-sheet";
import { SideExpenseDetail } from "@/app/(app)/trips/[tripId]/side-expenses/_components/side-expense-detail";
import { SideExpenseForm, type SideExpenseFormProps } from "@/app/(app)/trips/[tripId]/side-expenses/_components/side-expense-form";
import { SideExpensesScreen } from "@/app/(app)/trips/[tripId]/side-expenses/_components/side-expense-list";
import type {
  ExpenseCategory,
  ExpenseMember,
  SideExpenseDetailData,
  SideExpenseFormAction,
  SideExpenseRowData,
} from "@/app/(app)/trips/[tripId]/side-expenses/_components/types";

const HERE = "/dev/preview";
const CLOSE = `${HERE}#side-expenses`;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Trip order. บีม is the viewer (and so the payer on every form).
const MEMBERS: ExpenseMember[] = [
  { memberId: "m1", displayName: "ต้น" },
  { memberId: "m2", displayName: "มายด์" },
  { memberId: "m3", displayName: "บีม", isViewer: true },
  { memberId: "m4", displayName: "แพร" },
  { memberId: "m5", displayName: "ฟ้า" },
  { memberId: "m6", displayName: "กาย" },
  { memberId: "m7", displayName: "นุ่น" },
];
const member = (id: string) => MEMBERS.find((m) => m.memberId === id)!;

const CATEGORIES: ExpenseCategory[] = [
  { categoryId: "food", name: "อาหาร", defaultKey: "food" },
  { categoryId: "drinks", name: "เครื่องดื่ม", defaultKey: "drinks" },
  { categoryId: "stay", name: "ที่พัก", defaultKey: "stay" },
  { categoryId: "transport", name: "เดินทาง", defaultKey: "transport" },
  { categoryId: "activities", name: "กิจกรรม", defaultKey: "activities" },
  { categoryId: "other", name: "อื่นๆ", defaultKey: "other" },
];
const cat = (id: string) => CATEGORIES.find((c) => c.categoryId === id)!;

const saveAction: SideExpenseFormAction = async () => {
  await wait(1500);
  return { ok: true, data: undefined };
};
const errorAction: SideExpenseFormAction = async () => ({
  ok: false,
  error: "invalid",
  issues: [
    { path: "amount", code: "required" },
    { path: "title", code: "required" },
    { path: "member", code: "only_payer" },
  ],
});
const forbiddenAction: SideExpenseFormAction = async () => {
  await wait(600);
  return { ok: false, error: "forbidden" };
};
const closedAction: SideExpenseFormAction = async () => {
  await wait(600);
  return { ok: false, error: "closed" };
};

function fill(input: HTMLInputElement | null | undefined, value: string) {
  if (!input) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

type SheetState =
  | "new"
  | "massage"
  | "uneven"
  | "only-payer"
  | "errors"
  | "closed"
  | "forbidden"
  | "edit"
  | "edit-left"
  | "delete"
  | "delete-forbidden"
  | "delete-closed";

const LABELS: Record<SheetState, string> = {
  new: "form, empty: only the payer (บีม) ticked",
  massage: "form, the ticket's example: ฿2,000 split by 5 (คนละ ฿400, 4 owe บีม ฿1,600)",
  uneven: "form, uneven satang: ฿100 across 3 (คนละ ฿33.33–฿33.34)",
  "only-payer": "form, only the payer ticked with an amount: nobody owes yet (a hint, the server rejects it)",
  errors: "form errors: summary on top, a message under each field (submits on open)",
  closed: "form, Trip Closed while open (submits on open)",
  forbidden: "form, no longer allowed (submits on open)",
  edit: "form, edit: a saved Side expense split by 4",
  "edit-left": "form, edit with a Left member (กาย) in the split: list layout, untick to take out for good",
  delete: "delete: the confirm step",
  "delete-forbidden": "delete, not the recorder (submits on open)",
  "delete-closed": "delete, Trip Closed (submits on open)",
};

const formBase: Omit<SideExpenseFormProps, "action"> = {
  tripId: "t1",
  members: MEMBERS,
  categories: CATEGORIES,
  defaultCategoryId: "activities",
  today: "2027-04-04",
  closeHref: CLOSE,
};

const MEMBERS_WITH_LEFT = MEMBERS.map((m) => (m.memberId === "m6" ? { ...m, isLeft: true } : m));

function useFillSheet(state: SheetState | null) {
  useEffect(() => {
    if (!state) return;
    let timer: ReturnType<typeof setTimeout>;
    let tries = 0;
    const run = () => {
      const dialog = document.querySelector<HTMLElement>("[role=dialog] form")?.closest<HTMLElement>("[role=dialog]");
      if (!dialog) {
        if (tries++ < 30) timer = setTimeout(run, 200);
        return;
      }
      const input = (name: string) => dialog.querySelector<HTMLInputElement>(`input[name="${name}"]`);
      const click = (selector: string, index = 0) => dialog.querySelectorAll<HTMLElement>(selector)[index]?.click();
      const tick = (indexes: number[]) =>
        indexes.forEach((index, turn) => setTimeout(() => click('[role="checkbox"]', index), 80 * (turn + 1)));
      switch (state) {
        case "massage":
          fill(input("amount"), "2,000");
          fill(input("title"), "ค่านวดแผนไทย");
          tick([0, 1, 3, 4]);
          break;
        case "uneven":
          fill(input("amount"), "100");
          fill(input("title"), "น้ำมะพร้าว");
          click('[role="radio"][value="drinks"]');
          tick([3, 6]);
          break;
        case "only-payer":
          fill(input("amount"), "350");
          fill(input("title"), "ค่าเช่าร่ม");
          break;
        case "errors":
        case "closed":
        case "forbidden":
        case "delete-forbidden":
        case "delete-closed":
          dialog.querySelector("form")?.requestSubmit();
          break;
        default:
          break;
      }
    };
    timer = setTimeout(run, 450);
    return () => clearTimeout(timer);
  }, [state]);
}

function SheetFromQuery() {
  const params = useSearchParams();
  const raw = params.get("side-sheet");
  const state = raw && raw in LABELS ? (raw as SheetState) : null;
  useFillSheet(state);
  if (!state) return null;

  if (state === "delete" || state === "delete-forbidden" || state === "delete-closed") {
    const action = state === "delete" ? saveAction : state === "delete-forbidden" ? forbiddenAction : closedAction;
    return (
      <DeleteSideExpenseSheet
        key={state}
        tripId="t1"
        sideExpense={{ sideExpenseId: "s1", title: "ค่านวดแผนไทย", satang: 200_000, shareCount: 5 }}
        action={action}
        closeHref={CLOSE}
      />
    );
  }
  const action =
    state === "errors" ? errorAction : state === "closed" ? closedAction : state === "forbidden" ? forbiddenAction : saveAction;
  return (
    <SideExpenseForm
      key={state}
      {...formBase}
      action={action}
      members={state === "edit-left" ? MEMBERS_WITH_LEFT : MEMBERS}
      initial={
        state === "edit"
          ? { title: "ค่าเรือหางยาว", satang: 120_000, spentOn: "2027-04-03", categoryId: "transport", note: "จ่ายสดที่ท่าเรือ", memberIds: ["m1", "m3", "m4", "m5"] }
          : state === "edit-left"
            ? { title: "ค่าเช่าเจ็ตสกี", satang: 300_000, spentOn: "2027-04-02", categoryId: "activities", memberIds: ["m2", "m3", "m6"] }
            : undefined
      }
    />
  );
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

const sheetHref = (state: SheetState) => `${HERE}?side-sheet=${state}#side-expenses`;

const ROWS: SideExpenseRowData[] = [
  {
    sideExpenseId: "s1",
    title: "ค่านวดแผนไทย",
    satang: 200_000,
    spentOn: "2027-04-04",
    category: cat("activities"),
    paidBy: member("m3"),
    shareCount: 5,
    forViewer: { role: "paid", owedBackSatang: 160_000 },
    isEdited: false,
    href: "#side-expenses",
  },
  {
    sideExpenseId: "s2",
    title: "น้ำมะพร้าว",
    satang: 10_000,
    spentOn: "2027-04-04",
    category: cat("drinks"),
    paidBy: member("m4"),
    shareCount: 3,
    forViewer: { role: "share", satang: 3_334 },
    isEdited: true,
    href: "#side-expenses",
  },
  {
    sideExpenseId: "s3",
    title: "ของฝากร้านขนมเปี๊ยะเจ้าดังที่ต้องต่อคิวนานมากสำหรับที่บ้านทุกคน",
    satang: 84_000,
    spentOn: "2027-04-03",
    category: { categoryId: "added-1", name: "ช็อปปิง" },
    paidBy: { memberId: "m8", displayName: "พี่เต้ยหัวหน้าแก๊งท่องเที่ยวสายกินตัวจริง" },
    shareCount: 2,
    forViewer: { role: "none" },
    isEdited: false,
    href: "#side-expenses",
  },
];

const MANY: SideExpenseRowData[] = Array.from({ length: 12 }, (_, i) => {
  const base = ROWS[i % ROWS.length]!;
  const day = String(4 - Math.floor(i / 4)).padStart(2, "0");
  return { ...base, sideExpenseId: `many-${i}`, spentOn: `2027-04-${day}` };
});

const shares = (total: number, ids: string[]) =>
  splitEqually(total, ids).map(({ memberId, satang }) => ({ member: member(memberId), satang }));

const MASSAGE: SideExpenseDetailData = {
  sideExpenseId: "s1",
  title: "ค่านวดแผนไทย",
  satang: 200_000,
  spentOn: "2027-04-04",
  category: cat("activities"),
  note: "ร้านหน้าโรงแรม 1 ชั่วโมง",
  paidBy: member("m3"),
  recordedAt: "2027-04-04T12:10:00Z",
  isEdited: false,
  shares: shares(200_000, ["m1", "m2", "m3", "m4", "m5"]),
};

// แพร paid for others only (not herself), uneven satang, edited; the viewer (บีม) is in it.
const COCONUT: SideExpenseDetailData = {
  sideExpenseId: "s2",
  title: "น้ำมะพร้าว",
  satang: 10_000,
  spentOn: "2027-04-04",
  category: cat("drinks"),
  paidBy: member("m4"),
  recordedAt: "2027-04-04T08:30:00Z",
  isEdited: true,
  shares: shares(10_000, ["m3", "m5", "m7"]),
};

const LEFT: SideExpenseDetailData = {
  sideExpenseId: "s4",
  title: "ค่าเช่าเจ็ตสกี",
  satang: 300_000,
  spentOn: "2027-04-02",
  category: cat("activities"),
  paidBy: member("m3"),
  recordedAt: "2027-04-02T04:00:00Z",
  isEdited: false,
  shares: shares(300_000, ["m2", "m3", "m6"]).map((s) => (s.member.memberId === "m6" ? { ...s, member: { ...s.member, isLeft: true } } : s)),
};

export function SideExpensesDemos() {
  return (
    <>
      <State label="Form and delete sheets (open from the query; each fills itself)">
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

      <State label="List screen, empty, open Trip (any Member can add)">
        <Screen>
          <SideExpensesScreen rows={[]} backHref={CLOSE} addHref={sheetHref("new")} />
        </Screen>
      </State>
      <State label="List screen, filled: viewer paid (ได้คืน), viewer's share, not in it; edited; long Thai names; uneven satang">
        <Screen>
          <SideExpensesScreen rows={ROWS} backHref={CLOSE} addHref={sheetHref("massage")} />
        </Screen>
      </State>
      <State label="List screen, many items over three days, with ดูเพิ่ม">
        <Screen>
          <SideExpensesScreen rows={MANY} backHref={CLOSE} addHref={sheetHref("new")} moreHref="#side-expenses" />
        </Screen>
      </State>
      <State label="List screen, Trip Closed: read-only, lock line, no add">
        <Screen>
          <SideExpensesScreen rows={ROWS.slice(0, 2)} backHref={CLOSE} closed />
        </Screen>
      </State>
      <State label="List screen, Trip Closed and empty">
        <Screen>
          <SideExpensesScreen rows={[]} backHref={CLOSE} closed />
        </Screen>
      </State>

      <State label="Detail, the payer's view (บีม recorded it): edit and delete">
        <Screen>
          <SideExpenseDetail
            sideExpense={MASSAGE}
            manage={{ editHref: sheetHref("edit"), deleteHref: sheetHref("delete") }}
            historyHref="#side-expenses"
            backHref={CLOSE}
          />
        </Screen>
      </State>
      <State label="Detail, another Member's view: read-only; payer not in the split; uneven satang; edited">
        <Screen>
          <SideExpenseDetail sideExpense={COCONUT} historyHref="#side-expenses" backHref={CLOSE} />
        </Screen>
      </State>
      <State label="Detail, a Left member (กาย) keeps his share, marked">
        <Screen>
          <SideExpenseDetail
            sideExpense={LEFT}
            manage={{ editHref: sheetHref("edit-left"), deleteHref: sheetHref("delete") }}
            historyHref="#side-expenses"
            backHref={CLOSE}
          />
        </Screen>
      </State>
      <State label="Detail, Trip Closed: no manage, lock line">
        <Screen>
          <SideExpenseDetail sideExpense={MASSAGE} closed historyHref="#side-expenses" backHref={CLOSE} />
        </Screen>
      </State>

      <Suspense>
        <SheetFromQuery />
      </Suspense>
    </>
  );
}
