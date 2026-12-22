"use client";

// SUC-112: every round layout at phone widths, for a screenshot check (dev only). The Create trip money
// step's rounds (once, weekly, monthly, with and without errors) and S07 in the same repeat modes, in Thai
// and English, each in a frame as wide as the page's content on a 390pt and a 430pt iPhone (the root
// layout's 16px sides taken off).
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { FormAction } from "@/app/(app)/trips/[tripId]/collections/_components/types";
import { NewCollectionForm } from "@/app/(app)/trips/[tripId]/collections/new/_components/new-collection-form";
import { MoneyStep } from "@/app/(app)/trips/new/_components/money-step";
import type { CollectionDraft, CollectionField, HolderChoice } from "@/app/(app)/trips/new/_components/create-trip-steps";
import { emptyPromptPayEntry, type AccountChoice, type ReadQr } from "@/app/(app)/trips/_components/promptpay-entry";
import { locales, type Locale } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { MEMBERS } from "./fixtures";

const PEOPLE = MEMBERS.slice(0, 3).map((displayName, i) => ({ memberId: `m${i + 1}`, displayName }));
/** Content width on a 390pt and a 430pt phone. */
const PHONES = [
  { name: "iPhone 390pt", width: 358 },
  { name: "iPhone 430pt", width: 398 },
] as const;
const LANGS: Locale[] = ["th", "en"];

const noQr: ReadQr = async () => ({ ok: false, reason: "unreadable" }) as unknown as Awaited<ReturnType<ReadQr>>;

const ROUNDS: CollectionDraft[] = [
  { key: 1, repeat: "once", amount: "3,000", dueDate: "2027-01-09", untilDate: "", target: "" },
  { key: 2, repeat: "weekly", amount: "500", dueDate: "2027-01-09", untilDate: "2027-03-27", target: "" },
  { key: 3, repeat: "monthly", amount: "2000", dueDate: "2027-01-09", untilDate: "2027-06-27", target: "" },
];

function Frame({ label, width, children }: { label: string; width: number; children: ReactNode }) {
  return (
    <div className="mt-6" data-shot={label}>
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      <div style={{ width }} className="outline-1 outline-line">
        {children}
      </div>
    </div>
  );
}

function MoneyDemo({ lang, errors }: { lang: Locale; errors: boolean }) {
  const [holder, setHolder] = useState<HolderChoice>("me");
  const [account, setAccount] = useState<AccountChoice>("personal");
  const [promptPay, setPromptPay] = useState(emptyPromptPayEntry);
  const [collections, setCollections] = useState(ROUNDS);
  const issues = locales[lang].collections.new.issues;
  const collectionError = (index: number, field: CollectionField) => {
    if (!errors) return undefined;
    if (index === 1 && field === "amount") return issues.amount.invalid;
    if (index === 2 && field === "untilDate") return issues.untilDate.before_first;
    if (index === 2 && field === "target") return issues.target.invalid;
    return undefined;
  };
  return (
    <StringsProvider locale={lang} strings={locales[lang]}>
      {/* Its own form: each MoneyStep names its pills repeat-<key>, and radios group by name per form. */}
      <form lang={lang} onSubmit={(event) => event.preventDefault()}>
        <MoneyStep
          moneyMode="pool"
          onMoneyModeChange={() => {}}
          budget={{ type: "none", amount: "" }}
          onBudgetChange={() => {}}
          creatorName="ต้น"
          holder={holder}
          onHolderChange={setHolder}
          account={account}
          onAccountChange={setAccount}
          personalAccount="พร้อมเพย์ ···· 5678"
          promptPay={promptPay}
          onPromptPayChange={setPromptPay}
          readQr={noQr}
          collections={collections}
          onCollectionsChange={setCollections}
          collectionError={collectionError}
          startDate="2027-06-27"
        />
      </form>
    </StringsProvider>
  );
}

const save: FormAction = async () => ({ ok: true, data: undefined });
const fail: FormAction = async () => ({
  ok: false,
  error: "invalid",
  issues: [
    { path: "amount", code: "too_small" },
    { path: "untilDate", code: "before_first" },
    { path: "target", code: "invalid" },
  ],
});

/** Types into a controlled input the way a person would, so React sees the change. */
function fill(input: HTMLInputElement | null | undefined, value: string) {
  if (!input) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function NewCollectionDemo({ lang, repeat, errors }: { lang: Locale; repeat: "once" | "weekly" | "monthly"; errors: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const root = ref.current;
    if (!root || done.current) return;
    done.current = true;
    root.querySelector<HTMLInputElement>(`input[name="repeat"][value="${repeat}"]`)?.click();
    setTimeout(() => {
      fill(root.querySelector<HTMLInputElement>('input[name="amount"]'), errors ? "0" : "2,000");
      if (errors) setTimeout(() => root.querySelector("form")?.requestSubmit(), 100);
    }, 50);
  }, [repeat, errors]);
  return (
    <StringsProvider locale={lang} strings={locales[lang]}>
      <div ref={ref} lang={lang}>
        <NewCollectionForm
          members={PEOPLE}
          collectionNumber={2}
          defaultDueDate="2027-01-09"
          defaultUntilDate="2027-06-27"
          today="2026-12-22"
          action={errors ? fail : save}
        />
      </div>
    </StringsProvider>
  );
}

export function RoundLayoutDemos() {
  return (
    <>
      {LANGS.flatMap((lang) =>
        PHONES.flatMap((phone) => [
          <Frame key={`money-${lang}-${phone.width}`} label={`S03 money rounds, ${lang}, ${phone.name}`} width={phone.width}>
            <MoneyDemo lang={lang} errors={false} />
          </Frame>,
          <Frame key={`money-err-${lang}-${phone.width}`} label={`S03 money rounds with errors, ${lang}, ${phone.name}`} width={phone.width}>
            <MoneyDemo lang={lang} errors />
          </Frame>,
        ]),
      )}
      {LANGS.flatMap((lang) =>
        (["once", "weekly", "monthly"] as const).flatMap((repeat) =>
          [false, true].map((errors) => (
            <Frame
              key={`s07-${lang}-${repeat}-${errors}`}
              label={`S07 ${repeat}${errors ? " with errors" : ""}, ${lang}, ${PHONES[0].name}`}
              width={PHONES[0].width}
            >
              <NewCollectionDemo lang={lang} repeat={repeat} errors={errors} />
            </Frame>
          )),
        ),
      )}
    </>
  );
}
