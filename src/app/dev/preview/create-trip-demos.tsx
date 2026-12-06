"use client";

// SUC-8 screens for the design system preview (dev only): S02 loading and the S03 Create trip steps.
import { useEffect, useRef, type ReactNode } from "react";
import { MyTripsSkeleton } from "@/app/(app)/(my-trips)/_components/my-trips-skeleton";
import type { ReadQr } from "@/app/(app)/trips/_components/promptpay-entry";
import { CreateTripForm } from "@/app/(app)/trips/new/_components/create-trip-form";
import { getStrings } from "@/strings";

/** Types into a controlled input the way a person would, so React sees the change. */
function fill(input: HTMLInputElement | null | undefined, value: string) {
  if (!input) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Stands in for the on-device QR reader: any picked picture reads as an example phone QR. */
const exampleReadQr: ReadQr = async () => {
  await new Promise((resolve) => setTimeout(resolve, 600));
  return { ok: true, payload: "example-phone-payload", id: { kind: "phone", value: "0812345678" }, hadAmount: false };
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

/**
 * The real form, walked to a step by filling the details and pressing ต่อไป. The last step is never
 * submitted here: saving needs Appwrite.
 */
function CreateTripDemo({ step, collections, personalAccount, later }: { step: 0 | 1 | 2; collections?: "two" | "errors"; personalAccount?: string; later?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const root = ref.current;
    if (!root || done.current || step === 0) return;
    done.current = true;
    const t = getStrings().createTrip;
    const inputs = root.querySelectorAll<HTMLInputElement>("input");
    fill(inputs[0], "โตเกียว 5 วัน");
    fill(inputs[1], "Tokyo");
    const next = () =>
      Array.from(root.querySelectorAll<HTMLButtonElement>("button[type=submit]"))
        .find((b) => b.textContent === t.next)
        ?.click();
    const press = (label: string) =>
      Array.from(root.querySelectorAll<HTMLButtonElement>("button"))
        .find((b) => b.textContent === label)
        ?.click();
    // Two planned Collections; "errors" leaves one amount unreadable and one due date empty, then
    // presses สร้างทริป, which stops on the step's own checks. It presses only once both errors are
    // in place: a valid form would call the real createTripAction.
    const plan = () => {
      fill(root.querySelector<HTMLInputElement>('input[inputmode="numeric"]'), "0812345678");
      press(t.money.addCollection);
      // One press per render: add() builds on the Collections it was rendered with.
      setTimeout(() => press(t.money.addCollection), 50);
      setTimeout(() => {
        const amounts = root.querySelectorAll<HTMLInputElement>('fieldset input[inputmode="decimal"]');
        const dues = root.querySelectorAll<HTMLInputElement>('fieldset input[type="date"]');
        if (amounts.length !== 2 || dues.length !== 2) return;
        fill(amounts[0], "10,000");
        fill(dues[0], "2027-01-15");
        fill(amounts[1], collections === "errors" ? "ห้าพัน" : "5,000");
        if (collections === "two") fill(dues[1], "2027-03-01");
        if (collections === "errors" && dues[1]!.value === "")
          setTimeout(() => press(t.submit), 50);
      }, 150);
    };
    setTimeout(() => {
      next();
      if (step === 2)
        setTimeout(() => {
          next();
          if (collections) setTimeout(plan, 50);
          // SUC-86: "someone else, or not sure yet".
          if (later) setTimeout(() => root.querySelectorAll<HTMLButtonElement>('[role="radio"]')[1]?.click(), 50);
        }, 50);
    }, 50);
  }, [step, collections, later]);
  return (
    <div ref={ref} className="border-2 border-dashed border-line px-3">
      {/* The dates are picked in a sheet (SUC-88): later steps start with them set. */}
      <CreateTripForm
        creatorName="ต้น"
        maxOpenTrips={20}
        personalAccount={personalAccount}
        readQr={exampleReadQr}
        initialDates={step === 0 ? undefined : { start: "2027-04-03", end: "2027-04-07" }}
      />
    </div>
  );
}

export function CreateTripDemos() {
  return (
    <>
      <State label="S02 loading (loading.tsx)">
        <div className="border-2 border-dashed border-line px-3 pb-3">
          <MyTripsSkeleton />
        </div>
      </State>
      <State label="S03 step 1, details (back goes to My Trips)">
        <CreateTripDemo step={0} />
      </State>
      <State label="S03 step 2, look: big code field, tone pills, back in the top bar">
        <CreateTripDemo step={1} />
      </State>
      <State label="S03 step 3, money (the top-bar back and the browser back both return to the look step)">
        <CreateTripDemo step={2} />
      </State>
      <State label="S03 money (SUC-86): a Personal account is saved, so it is offered and chosen first">
        <CreateTripDemo step={2} personalAccount="พร้อมเพย์ ···· 5678" />
      </State>
      <State label="S03 money (SUC-86): someone else, or not sure yet: no account, no Collections, the note">
        <CreateTripDemo step={2} personalAccount="พร้อมเพย์ ···· 5678" later />
      </State>
      <State label="S03 money: two planned Collections, with the per-person total">
        <CreateTripDemo step={2} collections="two" />
      </State>
      <State label="S03 money: two Collections with field errors (unreadable amount, empty due date)">
        <CreateTripDemo step={2} collections="errors" />
      </State>
    </>
  );
}
