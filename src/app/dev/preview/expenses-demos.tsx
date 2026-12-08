"use client";

// SUC-20 Pool expense screens for the design system preview (dev only): S11 (sheet), S13 and the
// delete step. The sheets open from `?expense-sheet=<state>`, as the real routes will open them.
import { Suspense, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { buttonVariants } from "@/components/tp/button-variants";
import { tripStyle } from "@/components/tp/trip-style";
import type { FormAction } from "@/app/(app)/trips/[tripId]/collections/_components/types";
import { NewCollectionForm } from "@/app/(app)/trips/[tripId]/collections/new/_components/new-collection-form";
import { DeleteExpenseSheet } from "@/app/(app)/trips/[tripId]/expenses/_components/delete-expense-sheet";
import { ExpenseDetail, type ExpenseDetailProps } from "@/app/(app)/trips/[tripId]/expenses/_components/expense-detail";
import { PoolExpenseForm, type PoolExpenseFormProps } from "@/app/(app)/trips/[tripId]/expenses/_components/pool-expense-form";
import type {
  AddCategoryAction,
  ExpenseCategory,
  ExpenseFormAction,
  ExpenseMember,
} from "@/app/(app)/trips/[tripId]/expenses/_components/types";
import { splitEqually } from "@/domain/split";
import { cn } from "@/lib/utils";

const HERE = "/dev/preview";
const CLOSE = `${HERE}#expenses`;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Trip order, as ui-v1: ต้น (creator), กาย, นุ่น (the viewer), มิ้นท์, บอม, แพร (Money holder).
const MEMBERS: ExpenseMember[] = [
  { memberId: "m1", displayName: "ต้น" },
  { memberId: "m2", displayName: "กาย" },
  { memberId: "m3", displayName: "นุ่น", isViewer: true },
  { memberId: "m4", displayName: "มิ้นท์" },
  { memberId: "m5", displayName: "บอม" },
  { memberId: "m6", displayName: "แพร" },
];

const CATEGORIES: ExpenseCategory[] = [
  { categoryId: "food", name: "อาหาร", defaultKey: "food" },
  { categoryId: "drinks", name: "เครื่องดื่ม", defaultKey: "drinks" },
  { categoryId: "stay", name: "ที่พัก", defaultKey: "stay" },
  { categoryId: "transport", name: "เดินทาง", defaultKey: "transport" },
  { categoryId: "activities", name: "กิจกรรม", defaultKey: "activities" },
  { categoryId: "other", name: "อื่นๆ", defaultKey: "other" },
];

const saveAction: ExpenseFormAction = async () => {
  await wait(1500);
  return { ok: true, data: undefined };
};
const errorAction: ExpenseFormAction = async () => ({
  ok: false,
  error: "invalid",
  issues: [
    { path: "amount", code: "required" },
    { path: "title", code: "required" },
    { path: "member", code: "too_small" },
  ],
});
const forbiddenAction: ExpenseFormAction = async () => {
  await wait(600);
  return { ok: false, error: "forbidden" };
};
const closedAction: ExpenseFormAction = async () => {
  await wait(600);
  return { ok: false, error: "closed" };
};

let added = 0;
/** The Trip creator's add: "ลองไม่ผ่าน" fails, anything else is added. Names the Trip has are caught before this. */
const addCategory: AddCategoryAction = async (name) => {
  await wait(700);
  if (name === "ลองไม่ผ่าน") return { ok: false, error: "failed" };
  added += 1;
  return { ok: true, data: { categoryId: `added-${added}`, name } };
};

/** Types into a controlled input the way a person would, so React sees the change. */
function fill(input: HTMLInputElement | null | undefined, value: string) {
  if (!input) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

type SheetState =
  | "pool"
  | "chosen"
  | "uneven"
  | "over"
  | "errors"
  | "closed"
  | "add-category"
  | "duplicate"
  | "edit"
  | "edit-left"
  | "new-left"
  | "delete"
  | "delete-forbidden"
  | "delete-closed";

const LABELS: Record<SheetState, string> = {
  pool: "S11 pool-all: ฿5,940 split across all 6 (คนละ ฿990), category remembered",
  chosen: "S11 chosen subset: เลือกคน, 4 of 6 ticked (คนละ ฿1,485)",
  uneven: "S11 uneven satang: ฿100 across 3 (คนละ ฿33.33–฿33.34)",
  over: "S11 over the Pool wallet: ฿24,000 with ฿18,420 left (Shortfall note, not an error)",
  errors: "S11 errors: summary on top, a message under each field (submits on open)",
  closed: "S11 Trip Closed while open: its own line (submits on open)",
  "add-category": "S11 add category (Trip creator): the name field opens in place; try “ช้อปปิ้ง” or “ลองไม่ผ่าน”",
  duplicate: "S11 duplicate category: “ อาหาร ” is already there, so it is chosen instead",
  edit: "S11 edit: a saved expense split with 4 Members",
  "edit-left": "S11 edit, a Left member in the split: opens in เลือกคน with บอม ticked and marked; untick and tick again freely (SUC-26)",
  "new-left": "S11 new, the Trip has a Left member: ทุกคน (5) says it leaves บอม out; in เลือกคน he is unticked, tick by hand (SUC-26)",
  delete: "S13 delete: the confirm step",
  "delete-forbidden": "S13 delete, no longer allowed (submits on open)",
  "delete-closed": "S13 delete, Trip Closed (submits on open)",
};

const formBase: Omit<PoolExpenseFormProps, "action"> = {
  members: MEMBERS,
  categories: CATEGORIES,
  defaultCategoryId: "food",
  today: "2027-04-04",
  poolSatang: 1_842_000,
  moneyHolderName: "แพร",
  closeHref: CLOSE,
};

// บอม is a Left member: the server passes him marked, always (SUC-26). A stored split with him in it comes as a list.
const MEMBERS_WITH_LEFT = MEMBERS.map((m) => (m.memberId === "m5" ? { ...m, isLeft: true } : m));

/** Fills the open sheet for each state, after the drawer has mounted. */
function useFillSheet(state: SheetState | null) {
  useEffect(() => {
    if (!state) return;
    let timer: ReturnType<typeof setTimeout>;
    let tries = 0;
    const run = () => {
      const dialog = document.querySelector<HTMLElement>("[role=dialog] form")?.closest<HTMLElement>("[role=dialog]");
      // The drawer mounts late on a slow dev build: look again for up to 6 seconds.
      if (!dialog) {
        if (tries++ < 30) timer = setTimeout(run, 200);
        return;
      }
      const input = (name: string) => dialog.querySelector<HTMLInputElement>(`input[name="${name}"]`);
      const click = (selector: string, index = 0) => dialog.querySelectorAll<HTMLElement>(selector)[index]?.click();
      /** Unticks Members one render at a time, so each click sees the last one's result. */
      const untick = (indexes: number[]) =>
        indexes.forEach((index, turn) => setTimeout(() => click('[role="checkbox"]', index), 80 * (turn + 1)));
      switch (state) {
        case "pool":
          fill(input("amount"), "5,940");
          fill(input("title"), "ราเมนอิจิรัน");
          break;
        case "chosen":
          fill(input("amount"), "5,940");
          fill(input("title"), "ราเมนอิจิรัน");
          click('[role="radio"][value="some"]');
          untick([1, 5]);
          break;
        case "uneven":
          fill(input("amount"), "100");
          fill(input("title"), "น้ำแข็งไส");
          click('[role="radio"][value="drinks"]');
          click('[role="radio"][value="some"]');
          untick([1, 3, 5]);
          break;
        case "over":
          fill(input("amount"), "24,000");
          fill(input("title"), "ค่าโรงแรมคืนแรก");
          click('[role="radio"][value="stay"]');
          break;
        case "errors":
        case "closed":
          click('[role="radio"][value="some"]');
          setTimeout(() => {
            dialog.querySelectorAll<HTMLElement>('[role="checkbox"][data-state="checked"]').forEach((box) => box.click());
            dialog.querySelector("form")?.requestSubmit();
          }, 50);
          break;
        case "add-category":
          fill(input("amount"), "2,160");
          fill(input("title"), "ของฝากที่ดองกิ");
          click("button[aria-expanded]");
          break;
        case "duplicate":
          fill(input("amount"), "2,160");
          fill(input("title"), "ของฝากที่ดองกิ");
          click("button[aria-expanded]");
          setTimeout(() => {
            const name = dialog.querySelector<HTMLInputElement>("input:not([name])");
            fill(name, " อาหาร ");
            name?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
          }, 100);
          break;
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

/** Opens the sheet for `?expense-sheet=<state>`. */
function SheetFromQuery() {
  const params = useSearchParams();
  const raw = params.get("expense-sheet");
  const state = raw && raw in LABELS ? (raw as SheetState) : null;
  useFillSheet(state);
  if (!state) return null;

  if (state === "delete" || state === "delete-forbidden" || state === "delete-closed") {
    const action = state === "delete" ? saveAction : state === "delete-forbidden" ? forbiddenAction : closedAction;
    return (
      <DeleteExpenseSheet
        key={state}
        expense={{ expenseId: "x4", title: "ราเมนอิจิรัน", satang: 594_000 }}
        action={action}
        closeHref={CLOSE}
      />
    );
  }
  const action = state === "errors" ? errorAction : state === "closed" ? closedAction : saveAction;
  const creator = state === "add-category" || state === "duplicate";
  return (
    <PoolExpenseForm
      key={state}
      {...formBase}
      action={action}
      addCategory={creator ? addCategory : undefined}
      members={state === "edit-left" || state === "new-left" ? MEMBERS_WITH_LEFT : formBase.members}
      initial={
        state === "edit-left"
          ? { title: "รถไฟ Skyliner", satang: 780_000, spentOn: "2027-04-03", categoryId: "transport", chargedTo: ["m1", "m2", "m3", "m4", "m5", "m6"] }
          : state === "edit"
            ? {
                title: "แท็กซี่ไปชิบูย่า",
                satang: 384_000,
                spentOn: "2027-04-04",
                categoryId: "transport",
                note: "รวมทิปแล้ว",
                chargedTo: ["m1", "m2", "m3", "m5"],
              }
            : undefined
      }
      poolSatang={
        state === "edit" ? 1_842_000 + 384_000 : state === "edit-left" ? 1_842_000 + 780_000 : formBase.poolSatang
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

const shares = (total: number, ids: string[]) =>
  splitEqually(total, ids).map(({ memberId, satang }) => ({ member: MEMBERS.find((m) => m.memberId === memberId)!, satang }));

const RAMEN: ExpenseDetailProps["expense"] = {
  expenseId: "x4",
  title: "ราเมนอิจิรัน",
  satang: 594_000,
  spentOn: "2027-04-04",
  category: CATEGORIES[0]!,
  recordedBy: MEMBERS[2]!,
  recordedAt: "2027-04-04T05:40:00Z",
  isEdited: false,
  shares: shares(594_000, MEMBERS.map((m) => m.memberId)),
  chargedToAll: true,
};

const TAXI: ExpenseDetailProps["expense"] = {
  expenseId: "x3",
  title: "แท็กซี่ไปชิบูย่า",
  satang: 384_001,
  spentOn: "2027-04-04",
  category: CATEGORIES[3]!,
  note: "รวมทิปแล้ว",
  recordedBy: MEMBERS[0]!,
  recordedAt: "2027-04-04T02:15:00Z",
  isEdited: true,
  shares: shares(384_001, ["m1", "m2", "m3", "m5"]),
  chargedToAll: false,
};

const SHOPPING: ExpenseDetailProps["expense"] = {
  ...RAMEN,
  expenseId: "x6",
  title: "ของฝากที่ดองกิ ชุดใหญ่สำหรับที่บ้านและที่ทำงานทุกคน",
  satang: 216_000,
  category: { categoryId: "added-0", name: "ช้อปปิ้ง" },
  shares: shares(216_000, MEMBERS.map((m) => m.memberId)),
};

// บอม left after the train was split: his share stays, marked (the edit-left sheet edits it).
const SKYLINER: ExpenseDetailProps["expense"] = {
  expenseId: "x2",
  title: "รถไฟ Skyliner",
  satang: 780_000,
  spentOn: "2027-04-03",
  category: CATEGORIES[3]!,
  recordedBy: MEMBERS[5]!,
  recordedAt: "2027-04-03T01:05:00Z",
  isEdited: false,
  shares: shares(780_000, MEMBERS.map((m) => m.memberId)).map((s) =>
    s.member.memberId === "m5" ? { ...s, member: { ...s.member, isLeft: true } } : s,
  ),
  chargedToAll: false,
};

const sheetHref = (state: SheetState) => `${HERE}?expense-sheet=${state}#expenses`;
const MANAGE = { editHref: sheetHref("edit"), deleteHref: sheetHref("delete") };

const TOP_UP_MEMBERS = MEMBERS.map(({ memberId, displayName }) => ({ memberId, displayName }));
const collectionSave: FormAction = async () => {
  await wait(1500);
  return { ok: true, data: undefined };
};

export function ExpensesDemos() {
  return (
    <>
      <State label="S11 and S13 sheets (open from the query; each fills itself)">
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

      <State label="S13 detail, member view: split across everyone (ทุกคน (6)), not edited">
        <Screen>
          <ExpenseDetail expense={RAMEN} historyHref={`${HERE}/pool-log/history?record=x4`} backHref={CLOSE} />
        </Screen>
      </State>
      <State label="S13 detail, Trip creator view: 4 chosen, uneven satang (฿960–฿960.01), edited, with a note and manage links">
        <Screen>
          <ExpenseDetail expense={TAXI} manage={MANAGE} historyHref={`${HERE}/pool-log/history?record=x3`} backHref={CLOSE} />
        </Screen>
      </State>
      <State label="S13 detail, Trip creator view: a Left member (บอม) in the split keeps his share, marked ออกจากทริปแล้ว">
        <Screen>
          <ExpenseDetail
            expense={SKYLINER}
            manage={{ editHref: sheetHref("edit-left"), deleteHref: sheetHref("delete") }}
            historyHref={`${HERE}/pool-log/history?record=x2`}
            backHref={CLOSE}
          />
        </Screen>
      </State>
      <State label="S13 detail: a category the Trip creator added (tag icon), a long title, and the SUC-21 receipt slot">
        <Screen>
          <ExpenseDetail
            expense={SHOPPING}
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

      <State label="S07 top-up: the Shortfall prompt (?topUp=1) prefills ฿540 each to cover ฿3,240">
        <div className="border-2 border-dashed border-line p-3">
          <NewCollectionForm
            members={TOP_UP_MEMBERS}
            collectionNumber={3}
            defaultDueDate="2027-04-06"
            topUp={{ shortfallSatang: 324_000, suggestedPerMemberSatang: 54_000 }}
            action={collectionSave}
          />
        </div>
      </State>

      <Suspense>
        <SheetFromQuery />
      </Suspense>
    </>
  );
}
