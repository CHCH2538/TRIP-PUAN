"use client";

// SUC-26 Left member, for the design system preview (dev only). The Members list here is live:
// pick what the next action returns, open a row, and the list follows (marked, brought back, removed).
import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/tp/button";
import { buttonVariants } from "@/components/tp/button-variants";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import type { FormAction } from "@/app/(app)/trips/[tripId]/collections/_components/types";
import { NewCollectionForm } from "@/app/(app)/trips/[tripId]/collections/new/_components/new-collection-form";
import { BalanceBreakdown } from "@/app/(app)/trips/[tripId]/balance/[memberId]/_components/balance-breakdown";
import { breakdownProps } from "@/app/(app)/trips/[tripId]/balance/[memberId]/_components/balance-fixtures";
import { BalanceSummary, type BalanceSummaryRow } from "@/app/(app)/trips/[tripId]/members/_components/balance-summary";
import { MemberSheet, type SheetMember, type SheetStep } from "@/app/(app)/trips/[tripId]/members/_components/member-sheet";
import { LeftMemberBanner } from "@/app/(app)/trips/_components/left-member-banner";

const BASE = "/dev/preview";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Outcome = "ok" | "failed" | "forbidden";

// Example names only. Balances add up to the Pool wallet (฿2,350).
type Row = SheetMember & { balanceSatang: number | null };
const START: Row[] = [
  { id: "m1", name: "ต้น", isMe: true, isCreator: true, isMoneyHolder: false, isPendingMoneyHolder: false, isNameOnly: false, hasMoneyRecorded: true, balanceSatang: 120_000 },
  { id: "m2", name: "แพร", isMe: false, isCreator: false, isMoneyHolder: true, isPendingMoneyHolder: false, isNameOnly: false, hasMoneyRecorded: true, balanceSatang: 80_000 },
  { id: "m3", name: "มายด์", isMe: false, isCreator: false, isMoneyHolder: false, isPendingMoneyHolder: false, isNameOnly: false, hasMoneyRecorded: true, balanceSatang: -45_000 },
  { id: "m4", name: "บีม", isMe: false, isCreator: false, isMoneyHolder: false, isPendingMoneyHolder: false, isNameOnly: false, hasMoneyRecorded: false, balanceSatang: null },
  { id: "m5", name: "ฟ้า", isMe: false, isCreator: false, isMoneyHolder: false, isPendingMoneyHolder: true, isNameOnly: false, hasMoneyRecorded: true, balanceSatang: 30_000 },
  { id: "m6", name: "กาย", isMe: false, isCreator: false, isMoneyHolder: false, isPendingMoneyHolder: false, isNameOnly: false, hasMoneyRecorded: true, isLeft: true, balanceSatang: 60_000 },
  {
    id: "m7",
    name: "น้องนุ่นที่มาด้วยแค่สองวันแรกของทริป",
    isMe: false,
    isCreator: false,
    isMoneyHolder: false,
    isPendingMoneyHolder: false,
    isNameOnly: true,
    hasMoneyRecorded: true,
    isLeft: true,
    balanceSatang: 0,
  },
];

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

/** The Members screen as the Trip creator sees it, with the sheet from `?member=` and `&step=`. */
function MembersScreen() {
  const params = useSearchParams();
  const [rows, setRows] = useState<Row[]>(START);
  const [outcome, setOutcome] = useState<Outcome>("ok");

  const result = async (change?: () => void): Promise<ActionResult> => {
    await wait(900);
    if (outcome !== "ok") return { ok: false, error: outcome };
    change?.();
    return { ok: true, data: undefined };
  };
  const setLeft = (id: string, isLeft: boolean) => setRows((all) => all.map((r) => (r.id === id ? { ...r, isLeft } : r)));
  const markLeftAction: FormAction = (_state, data) => result(() => setLeft(String(data.get("memberId")), true));
  const bringBackAction: FormAction = (_state, data) => result(() => setLeft(String(data.get("memberId")), false));
  const calls = {
    remove: ({ memberId }: { memberId?: string }) => result(() => setRows((all) => all.filter((r) => r.id !== memberId))),
    proposeHolder: () => result(),
    cancelHolderRequest: () => result(),
  };

  const raw = params.get("step");
  const step: SheetStep = raw === "remove" || raw === "holder" || raw === "leave" ? raw : "actions";
  const open = rows.find((r) => r.id === params.get("member")) ?? null;
  const summary: BalanceSummaryRow[] = rows.map((r) => ({
    memberId: r.id,
    displayName: r.name,
    isViewer: r.isMe,
    isCreator: r.isCreator,
    isMoneyHolder: r.isMoneyHolder,
    isPendingMoneyHolder: r.isPendingMoneyHolder,
    isNameOnly: r.isNameOnly,
    isLeft: r.isLeft,
    balanceSatang: r.balanceSatang,
    hasShares: true,
    href: "#left-member",
  }));

  return (
    <>
      <div className="flex flex-wrap gap-2" role="group" aria-label="the next action returns">
        {(["ok", "failed", "forbidden"] as const).map((key) => (
          <Button key={key} size="sm" variant={key === outcome ? "primary" : "secondary"} aria-pressed={key === outcome} onClick={() => setOutcome(key)}>
            {key}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={() => setRows(START)}>
          reset list
        </Button>
      </div>
      <div className="mt-3 border-2 border-dashed border-line p-3">
        <BalanceSummary rows={summary} poolSatang={245_000} shortfallSatang={0} rowAction={(id) => `${BASE}?member=${encodeURIComponent(id)}`} />
      </div>
      <MemberSheet
        tripId="t1"
        basePath={BASE}
        member={open}
        step={step}
        holderName="แพร"
        isMoneyHolderLocked={false}
        markLeftAction={markLeftAction}
        bringBackAction={bringBackAction}
        calls={calls}
      />
    </>
  );
}

const sheetLink = (member: string, step?: string) => `${BASE}?member=${member}${step ? `&step=${step}` : ""}`;

export function LeftMemberDemos() {
  return (
    <>
      <p className="m-0 mt-2 text-small text-ink-muted" lang="en">
        A Member with money recorded is never deleted: the Trip creator records that they left. Their payments and Balance stay;
        new ทุกคน expenses and new Collections leave them out. Bring back undoes it. No money recorded: remove, as before.
      </p>

      <State label="Members (S16), Trip creator: pick what the next action returns, then open a row. The list follows.">
        <Suspense>
          <MembersScreen />
        </Suspense>
      </State>

      <State label="each sheet state, straight from the URL">
        <ul className="m-0 grid list-none gap-2 p-0">
          {[
            ["มายด์: money recorded → mark as left", sheetLink("m3")],
            ["มายด์: the confirm (what changes, what stays)", sheetLink("m3", "leave")],
            ["บีม: no money → remove, as today", sheetLink("m4")],
            ["บีม: remove confirm, as today", sheetLink("m4", "remove")],
            ["แพร: Money holder, can't leave", sheetLink("m2")],
            ["ฟ้า: pending Money holder, cancel the request first", sheetLink("m5")],
            ["ต้น: Trip creator, always in the Trip", sheetLink("m1")],
            ["กาย: Left → bring back", sheetLink("m6")],
            ["long name-only Left member → bring back", sheetLink("m7")],
          ].map(([label, href]) => (
            <li key={href}>
              <Link href={href!} scroll={false} className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}>
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </State>

      <State label="S11 หารกับ: ทุกคน leaves Left members out (and says so); in เลือกคน they are unticked and can be ticked by hand">
        <div className="flex flex-wrap gap-2">
          <Link href="/dev/preview?expense-sheet=new-left#expenses" scroll={false} className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}>
            new expense, Trip with a Left member
          </Link>
          <Link href="/dev/preview?expense-sheet=edit-left#expenses" scroll={false} className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}>
            edit, a Left member in the split
          </Link>
        </div>
      </State>

      <State label="S07 new Collection: Left members aren't asked to pay, and the form says who">
        <div className="border-2 border-dashed border-line p-3">
          <NewCollectionForm
            members={[
              { memberId: "m1", displayName: "ต้น" },
              { memberId: "m2", displayName: "แพร" },
              { memberId: "m3", displayName: "มายด์" },
              { memberId: "m4", displayName: "บีม" },
            ]}
            leftMembers={[
              { memberId: "m6", displayName: "กาย" },
              { memberId: "m7", displayName: "น้องนุ่นที่มาด้วยแค่สองวันแรกของทริป" },
            ]}
            collectionNumber={2}
            defaultDueDate="2027-04-06"
            action={async () => {
              await wait(900);
              return { ok: true, data: undefined };
            }}
          />
        </div>
      </State>

      <State label="LeftMemberBanner (the Left member themself, top of every Trip screen): owes">
        <LeftMemberBanner balanceSatang={-45_000} balanceHref="#left-member" />
      </State>
      <State label="… owed money">
        <LeftMemberBanner balanceSatang={60_000} balanceHref="#left-member" />
      </State>
      <State label="… paid in, nothing shared yet (no sign, no word)">
        <LeftMemberBanner balanceSatang={150_000} hasShares={false} balanceHref="#left-member" />
      </State>
      <State label="… nothing recorded">
        <LeftMemberBanner balanceSatang={null} balanceHref="#left-member" />
      </State>

      <State label="Balance breakdown, their own: the banner, no Balance row (the screen is the Balance)">
        <div className="border-2 border-dashed border-line px-3 pb-3">
          <BalanceBreakdown {...breakdownProps({ member: { memberId: "m6", displayName: "กาย", isLeft: true } })} />
        </div>
      </State>
      <State label="Balance breakdown, someone else's: the ออกจากทริปแล้ว pill under the title">
        <div className="border-2 border-dashed border-line px-3 pb-3">
          <BalanceBreakdown {...breakdownProps({ isViewer: false, member: { memberId: "m6", displayName: "กาย", isLeft: true } })} />
        </div>
      </State>
    </>
  );
}
