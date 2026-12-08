"use client";

// SUC-13 S14 Approvals in the preview (dev only): the queue with every flag, both sheets, and the
// toast after deciding. The sheets open from `?approvals-sheet=`, as `?confirm=` / `?reject=` do.
import { Suspense, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Banner } from "@/components/tp/banner";
import { Button } from "@/components/tp/button";
import { Section } from "@/components/tp/section";
import { TopBar } from "@/components/tp/top-bar";
import { tripStyle } from "@/components/tp/trip-style";
import { ConfirmSlipSheet } from "@/app/(app)/trips/[tripId]/approvals/_components/confirm-slip-sheet";
import { decisionToastText } from "@/app/(app)/trips/[tripId]/approvals/_components/decision-toast";
import { RejectSlipSheet } from "@/app/(app)/trips/[tripId]/approvals/_components/reject-slip-sheet";
import { slipBlocker } from "@/app/(app)/trips/[tripId]/approvals/_components/slip-blocker";
import { SlipCard } from "@/app/(app)/trips/[tripId]/approvals/_components/slip-card";
import type { FormAction } from "@/app/(app)/trips/[tripId]/collections/_components/types";
import { SavedToast } from "@/app/(app)/trips/[tripId]/collections/[collectionId]/_components/saved-toast";
import { parseBaht } from "@/domain/money";
import type { SlipDecision, SlipToReview } from "@/server/data/slip-review";
import { format, getStrings } from "@/strings";
import demoSlip from "./demo-slip.jpg";

const HERE = "/dev/preview";
const CLOSE = `${HERE}#approvals`;
const TODAY = "2027-01-15";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const slip = (slipId: string, memberName: string, overrides: Partial<SlipToReview> = {}): SlipToReview => ({
  slipId,
  memberName,
  collection: { id: "c1", number: 1, name: null },
  owedSatang: 1_000_000,
  sentAt: "2027-01-15T07:32:00.000Z",
  imageSrc: demoSlip.src,
  isUnchecked: false,
  holderChanged: false,
  needsBankCheck: false,
  isForEarlierHolder: false,
  isFromRemovedMember: false,
  settlingBlocked: false,
  ...overrides,
});

/** Oldest first, one of each: plain, unreadable, holder changed, no Collection, for an earlier holder, sender left, settling. */
const QUEUE: SlipToReview[] = [
  slip("s-plain", "นุ่น", { sentAt: "2027-01-14T02:10:00.000Z" }),
  slip("s-unreadable", "กาย", { sentAt: "2027-01-14T09:45:00.000Z", isUnchecked: true, needsBankCheck: true }),
  slip("s-holder", "มิ้นท์", { sentAt: "2027-01-15T01:20:00.000Z", holderChanged: true, needsBankCheck: true }),
  slip("s-none", "บอม", { sentAt: "2027-01-15T06:05:00.000Z", collection: null, owedSatang: 0, needsBankCheck: true }),
  slip("s-earlier", "ต้น", { sentAt: "2027-01-15T07:32:00.000Z", isForEarlierHolder: true }),
  slip("s-removed", "", { sentAt: "2027-01-15T08:10:00.000Z", isFromRemovedMember: true }),
  slip("s-settling", "ฟ้า", { sentAt: "2027-01-15T08:40:00.000Z", settlingBlocked: true }),
];

const sheetHref = (sheet: "confirm" | "reject", slipId: string) => `${HERE}?approvals-sheet=${sheet}&slip=${slipId}#approvals`;

/** One S14 screen: the page's TopBar over the queue, on the Trip's colour. */
function Screen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      <div className="border-2 border-dashed border-line px-3 pb-4" style={tripStyle("tomato")}>
        <TopBar as="h2" title={getStrings().approvals.title} backHref={CLOSE} />
        {children}
      </div>
    </div>
  );
}

function Queue({ canDecide }: { canDecide: boolean }) {
  const t = getStrings().approvals;
  return (
    <Section title={format(t.slips, { count: QUEUE.length })}>
      {QUEUE.map((s) => (
        <SlipCard
          key={s.slipId}
          slip={s}
          today={TODAY}
          canDecide={canDecide}
          confirmHref={sheetHref("confirm", s.slipId)}
          rejectHref={sheetHref("reject", s.slipId)}
        />
      ))}
    </Section>
  );
}

/**
 * Opens a sheet from the query. The stand-in actions check what the server checks (the bank tick, a
 * reason), then close the sheet and show the toast the page would read back from the records.
 */
function SheetFromQuery({ onDecided }: { onDecided: (decision: SlipDecision) => void }) {
  const router = useRouter();
  const params = useSearchParams();
  const sheet = params.get("approvals-sheet");
  const picked = QUEUE.find((s) => s.slipId === params.get("slip"));
  if (!picked) return null;

  const decided = (decision: SlipDecision) => {
    onDecided(decision);
    router.push(CLOSE, { scroll: false });
  };
  const confirm: FormAction = async (_state, formData) => {
    await wait(800);
    if (picked.needsBankCheck && formData.get("checkedBank") !== "true") {
      return { ok: false, error: "invalid", issues: [{ path: "checkedBank", code: "required" }] };
    }
    const amount = parseBaht(String(formData.get("amount") ?? ""));
    if (amount === null) return { ok: false, error: "invalid", issues: [{ path: "amount", code: "required" }] };
    const owed = picked.owedSatang;
    decided({
      status: "confirmed",
      memberName: picked.memberName,
      amountSatang: amount,
      hasCollection: picked.collection !== null,
      leftSatang: picked.collection ? Math.max(0, owed - amount) : 0,
      extraSatang: picked.collection ? Math.max(0, amount - owed) : 0,
    });
    return { ok: true, data: undefined };
  };
  const reject: FormAction = async (_state, formData) => {
    await wait(800);
    if (!String(formData.get("reason") ?? "").trim()) return { ok: false, error: "invalid", issues: [{ path: "reason", code: "required" }] };
    decided({ status: "rejected", memberName: picked.memberName });
    return { ok: true, data: undefined };
  };

  if (sheet === "confirm" && !slipBlocker(picked)) {
    return <ConfirmSlipSheet key={picked.slipId} slip={picked} sentTime="15 ม.ค. 14:32 น." action={confirm} closeHref={CLOSE} />;
  }
  if (sheet === "reject") {
    return (
      <RejectSlipSheet key={picked.slipId} slip={picked} holderName="แพร" sentTime="15 ม.ค. 14:32 น." action={reject} closeHref={CLOSE} />
    );
  }
  return null;
}

const TOASTS: Array<[string, SlipDecision]> = [
  ["confirmed, paid", { status: "confirmed", memberName: "นุ่น", amountSatang: 1_000_000, hasCollection: true, leftSatang: 0, extraSatang: 0 }],
  ["confirmed, part", { status: "confirmed", memberName: "นุ่น", amountSatang: 600_000, hasCollection: true, leftSatang: 400_000, extraSatang: 0 }],
  ["confirmed, over", { status: "confirmed", memberName: "นุ่น", amountSatang: 1_200_000, hasCollection: true, leftSatang: 0, extraSatang: 200_000 }],
  ["confirmed, no Collection", { status: "confirmed", memberName: "บอม", amountSatang: 150_000, hasCollection: false, leftSatang: 0, extraSatang: 0 }],
  ["rejected", { status: "rejected", memberName: "นุ่น" }],
];

export function ApprovalsDemos() {
  const t = getStrings().approvals;
  const [toast, setToast] = useState<{ turn: number; decision: SlipDecision } | null>(null);
  const show = (decision: SlipDecision) => setToast((last) => ({ turn: (last?.turn ?? 0) + 1, decision }));

  return (
    <>
      <Screen label="S14 queue, oldest first: plain; unreadable QR; holder changed; no Collection; sent to an earlier holder (reject only). The buttons open the sheets.">
        <Queue canDecide />
      </Screen>
      <Screen label="S14 while a new Money holder is asked: nothing can be decided">
        <Banner variant="info" title={t.holderChangingTitle} body={t.holderChangingBody} className="mt-2 mb-4" />
        <Queue canDecide={false} />
      </Screen>
      <div className="mt-6">
        <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
          The toast after deciding (the page reads it back from the records, never from the query)
        </p>
        <div className="flex flex-wrap gap-2">
          {TOASTS.map(([label, decision]) => (
            <Button key={label} variant="secondary" size="sm" lang="en" onClick={() => show(decision)}>
              {label}
            </Button>
          ))}
        </div>
      </div>
      {toast ? <SavedToast key={toast.turn} message={decisionToastText(toast.decision, getStrings().approvals)} clearHref={CLOSE} /> : null}
      <Suspense>
        <SheetFromQuery onDecided={show} />
      </Suspense>
    </>
  );
}
