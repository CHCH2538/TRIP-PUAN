"use client";

// SUC-113: Create trip's money step and every sheet of a no-pool Trip, one at a time (`?screen=<id>`), on
// sample data. Nothing is saved: the actions only answer.
import { useEffect, useRef, type ReactNode } from "react";
import { CreateTripForm } from "@/app/(app)/trips/new/_components/create-trip-form";
import { DeleteSideExpenseSheet } from "@/app/(app)/trips/[tripId]/side-expenses/_components/delete-side-expense-sheet";
import { MyBudgetSheet } from "@/app/(app)/trips/[tripId]/side-expenses/_components/my-budget-sheet";
import { SideExpenseForm, type SideExpenseFormProps } from "@/app/(app)/trips/[tripId]/side-expenses/_components/side-expense-form";
import { BudgetSheet } from "@/app/(app)/trips/[tripId]/settings/_components/budget-sheet";
import { DeleteTripSheet } from "@/app/(app)/trips/[tripId]/settings/_components/delete-trip-sheet";
import { MoneyModeSheet } from "@/app/(app)/trips/[tripId]/settings/_components/money-mode-sheet";
import type { SideExpenseFormAction } from "@/app/(app)/trips/[tripId]/side-expenses/_components/types";
import type { FormAction } from "@/app/(app)/trips/[tripId]/collections/_components/types";
import { CATEGORIES, MEMBERS, NO_POOL } from "./fixtures";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const okAction: FormAction = async () => {
  await wait(1500);
  return { ok: true, data: undefined };
};
const saveAction: SideExpenseFormAction = async () => {
  await wait(1500);
  return { ok: true, data: undefined };
};
const changedAction: SideExpenseFormAction = async () => ({ ok: false, error: "invalid", issues: [{ path: "hide", code: "changed" }] });

function fill(input: HTMLInputElement | null | undefined, value: string) {
  if (!input) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/** The real form walked to its money step, then one of the three choices pressed. Never submitted. */
function CreateMoneyStep({ choice }: { choice: 0 | 1 | 2 }) {
  const ref = useRef<HTMLDivElement>(null);
  const isDone = useRef(false);
  useEffect(() => {
    const root = ref.current;
    if (!root || isDone.current) return;
    isDone.current = true;
    const inputs = root.querySelectorAll<HTMLInputElement>("input");
    fill(inputs[0], "เชียงใหม่ 5 วัน");
    fill(inputs[1], "เชียงใหม่");
    const next = () => root.querySelector<HTMLButtonElement>("button[type=submit]")?.click();
    void (async () => {
      await wait(50);
      next();
      await wait(100);
      next();
      await wait(100);
      root.querySelectorAll<HTMLElement>('[role="radio"]')[choice]?.click();
    })();
  }, [choice]);
  return (
    <div ref={ref}>
      <CreateTripForm creatorName="นุ่น" maxOpenTrips={20} personalAccount="พร้อมเพย์ ···· 5678" initialDates={{ start: "2027-04-03", end: "2027-04-07" }} />
    </div>
  );
}

const FORM: SideExpenseFormProps = {
  tripId: "t1",
  members: MEMBERS,
  categories: CATEGORIES,
  defaultCategoryId: "food",
  today: "2027-04-04",
  action: saveAction,
  closeHref: NO_POOL,
  noPool: { payBack: true, hidePromise: "amount", isGuessable: false },
};
const GIFT = { title: "ของขวัญวันเกิดแพร", satang: 59_000, spentOn: "2027-04-04", categoryId: "other", memberIds: ["m2"], payBack: true };
const DINNER = { title: "หมูกระทะริมปิง", satang: 128_000, spentOn: "2027-04-04", categoryId: "food", memberIds: ["m1", "m2", "m3", "m4"], payBack: true };
const PARTS = MEMBERS.map((m, i) => ({ memberId: m.memberId, displayName: m.displayName, satang: [200_000, 300_000, 200_000, 300_000][i]! }));

const deleteTrip = (
  <DeleteTripSheet tripId="t1" tripName="เชียงใหม่ 5 วัน" memberCount={4} poolSatang={0} noPoolSpentSatang={804_000} hasOpenBalance hasMoney archiveHref={NO_POOL} action={okAction} closeHref={NO_POOL} />
);

export const SHEETS: Record<string, { label: string; node: ReactNode }> = {
  "create-pool": { label: "Create trip, money: collect a pool (today's flow)", node: <CreateMoneyStep choice={0} /> },
  "create-log": { label: "Create trip, money: no pool, log what is spent (press งบ for the budget sheet)", node: <CreateMoneyStep choice={1} /> },
  "create-treat": { label: "Create trip, money: I pay for everyone", node: <CreateMoneyStep choice={2} /> },
  form: { label: "new bill: everyone ticked, others pay back", node: <SideExpenseForm {...FORM} /> },
  "form-shared": { label: "a bill split by everyone", node: <SideExpenseForm {...FORM} initial={DINNER} /> },
  "form-treat": { label: "a treat", node: <SideExpenseForm {...FORM} initial={{ ...DINNER, payBack: false }} /> },
  "form-own": { label: "only for me: the hide switch", node: <SideExpenseForm {...FORM} initial={GIFT} /> },
  "form-hidden": { label: "hidden: others see only the amount (tick someone for the question)", node: <SideExpenseForm {...FORM} initial={{ ...GIFT, hidden: true }} /> },
  "form-hidden-split": {
    label: "hidden on a split budget, a Trip of two",
    node: <SideExpenseForm {...FORM} members={MEMBERS.slice(0, 2)} noPool={{ payBack: true, hidePromise: "owner", isGuessable: true }} initial={{ ...GIFT, hidden: true }} />,
  },
  "form-changed": { label: "the budget changed while the form was open (press save)", node: <SideExpenseForm {...FORM} action={changedAction} initial={{ ...GIFT, hidden: true }} /> },
  "delete-bill": { label: "delete a bill", node: <DeleteSideExpenseSheet tripId="t1" sideExpense={{ sideExpenseId: "b1", title: "หมูกระทะริมปิง", satang: 128_000, shareCount: 4 }} action={saveAction} closeHref={NO_POOL} isNoPool /> },
  "my-budget": { label: "my own private budget", node: <MyBudgetSheet satang={300_000} action={okAction} closeHref={NO_POOL} /> },
  "money-mode": { label: "Trip settings: how the Trip handles money", node: <MoneyModeSheet current="log" action={okAction} closeHref={NO_POOL} /> },
  "budget-none": { label: "Trip settings: the budget, none yet", node: <BudgetSheet budget={null} members={PARTS} action={okAction} closeHref={NO_POOL} /> },
  "budget-split": { label: "Trip settings: a split budget, edited parts", node: <BudgetSheet budget={{ type: "split", satang: 1_000_000 }} members={PARTS} action={okAction} closeHref={NO_POOL} /> },
  "budget-private": { label: "Trip settings: private budgets", node: <BudgetSheet budget={{ type: "private", satang: 300_000 }} members={PARTS} action={okAction} closeHref={NO_POOL} /> },
  "delete-trip": { label: "delete the Trip", node: deleteTrip },
};

export function NoPoolSheet({ id }: { id: string }) {
  return SHEETS[id]?.node ?? null;
}

export function NoPoolSheetLinks({ screens }: { screens: Array<{ id: string; label: string }> }) {
  const all = [...screens, ...Object.entries(SHEETS).map(([id, { label }]) => ({ id, label }))];
  return (
    <ul className="m-0 mt-2 grid list-none gap-1 p-0">
      {all.map(({ id, label }) => (
        <li key={id}>
          <a href={`${NO_POOL}?screen=${id}`} className="inline-flex min-h-8 items-center gap-2 text-small" lang="en">
            <b className="underline underline-offset-2">{id}</b> {label}
          </a>
        </li>
      ))}
    </ul>
  );
}
