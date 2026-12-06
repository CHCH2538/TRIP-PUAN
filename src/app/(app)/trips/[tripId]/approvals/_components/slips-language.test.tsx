// @vitest-environment jsdom
// SUC-100: the Slips side of Approvals reads the session's language (the StringsProvider the root
// layout sets), not the Thai catalogue directly. Each piece is rendered in English and in Thai.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import type { SlipToReview } from "@/server/data/slip-review";
import { locales, type Locale } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { ApprovalsBlock } from "./approvals-block";
import { ConfirmSlipSheet } from "./confirm-slip-sheet";
import { RejectSlipSheet } from "./reject-slip-sheet";
import { SlipCard } from "./slip-card";
import { slipSenderName } from "./slip-blocker";

// SUC-99: this test asserts the wording on screen, so it reads the catalogue as written; the joined text is
// covered by src/strings/keep-together.test.tsx.
vi.mock("@/strings/keep-together", async (original) => ({ ...(await original<typeof import("@/strings/keep-together")>()), keepCatalogueTogether: <T,>(catalogue: T) => catalogue }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);

const inLocale = (locale: Locale, ui: ReactNode) =>
  render(
    <StringsProvider locale={locale} strings={locales[locale]}>
      {ui}
    </StringsProvider>,
  );

// Thai letters and marks (U+0E01 to U+0E7F) except the baht sign U+0E3F, which is currency, not language.
const THAI = new RegExp(`[${String.fromCharCode(0x0e01)}-${String.fromCharCode(0x0e3e)}${String.fromCharCode(0x0e40)}-${String.fromCharCode(0x0e7f)}]`);
// Everything a screen says: its text, plus the alt text and labels a reader hears.
const heard = () =>
  [
    document.body.textContent ?? "",
    ...[...document.querySelectorAll("[alt], [aria-label], [placeholder]")].map(
      (el) => `${el.getAttribute("alt") ?? ""} ${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("placeholder") ?? ""}`,
    ),
  ].join(" ");

const slip = (overrides: Partial<SlipToReview> = {}): SlipToReview => ({
  slipId: "s1",
  memberName: "Noon",
  collection: { id: "c1", number: 1, name: null },
  owedSatang: 1_000_000,
  sentAt: "2026-12-03T07:32:00.000Z",
  imageSrc: "/api/trips/t1/slips/s1/image",
  isUnchecked: false,
  holderChanged: false,
  needsBankCheck: false,
  isForEarlierHolder: false,
  isFromRemovedMember: false,
  settlingBlocked: false,
  ...overrides,
});
const card = (s: SlipToReview) => <SlipCard slip={s} today="2026-12-03" confirmHref="/c" rejectHref="/r" canDecide />;
const ok = async (): Promise<ActionResult> => ({ ok: true, data: undefined });
const confirmSheet = (s: SlipToReview, action: () => Promise<ActionResult> = ok) => (
  <ConfirmSlipSheet slip={s} action={action} closeHref="/a" sentTime="14:32" />
);
const rejectSheet = (s: SlipToReview) => <RejectSlipSheet slip={s} holderName="Prae" action={ok} closeHref="/a" sentTime="14:32" />;

describe("slipSenderName", () => {
  it("names a sender who left in the language it is given", () => {
    expect(slipSenderName({ memberName: "", isFromRemovedMember: true }, locales.en.approvals)).toBe("Someone no longer in the Trip");
    expect(slipSenderName({ memberName: "", isFromRemovedMember: true }, locales.th.approvals)).toBe(locales.th.approvals.removedSender);
  });
});

describe("SlipCard", () => {
  it("English: the label, time, check line and buttons are English, and the Slip picture says who sent it", () => {
    inLocale("en", card(slip()));
    expect(screen.getByRole("img", { name: "Noon's Slip" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "View Slip full screen" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Money received" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Reject" })).toBeTruthy();
    expect(THAI.test(heard())).toBe(false);
  });

  it("English, with no Collection and a holder change: no Thai", () => {
    inLocale("en", card(slip({ collection: null, isUnchecked: true, holderChanged: true })));
    expect(heard()).toContain("No Collection given");
    expect(THAI.test(heard())).toBe(false);
  });

  it.each([
    ["earlierHolder", { isForEarlierHolder: true }],
    ["removedMember", { isFromRemovedMember: true, memberName: "" }],
    ["settling", { settlingBlocked: true }],
  ] as const)("English, blocked (%s): the Warning and its help are English", (_, overrides) => {
    inLocale("en", card(slip(overrides)));
    expect(THAI.test(heard())).toBe(false);
    expect(screen.queryByRole("link", { name: "Money received" })).toBeNull();
  });

  it("Thai", () => {
    inLocale("th", card(slip({ memberName: "นุ่น" })));
    expect(screen.getByRole("img", { name: "สลิปของนุ่น" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ได้รับเงินแล้ว" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ไม่ผ่าน" })).toBeTruthy();
    expect(THAI.test(heard())).toBe(true);
  });
});

describe("ConfirmSlipSheet", () => {
  it("English: the title, the amount line, the Slip picture and the bank tick are English", () => {
    inLocale("en", confirmSheet(slip({ needsBankCheck: true, isUnchecked: true, holderChanged: true })));
    expect(screen.getByRole("dialog", { name: "Confirm the amount received" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Noon's Slip" })).toBeTruthy();
    expect(THAI.test(heard())).toBe(false);
  });

  it("English, no Collection: the Balance line is English", () => {
    inLocale("en", confirmSheet(slip({ collection: null, needsBankCheck: true })));
    expect(THAI.test(heard())).toBe(false);
  });

  it("English: a rate limit comes back in English", async () => {
    const limited = vi.fn(async (): Promise<ActionResult> => ({ ok: false, error: "rate_limited" }));
    inLocale("en", confirmSheet(slip(), limited));
    fireEvent.submit(document.querySelector("form")!);
    await waitFor(() => expect(heard()).toContain(locales.en.limits.tryLater));
    expect(THAI.test(heard())).toBe(false);
  });

  it("Thai", () => {
    inLocale("th", confirmSheet(slip({ memberName: "นุ่น" })));
    expect(screen.getByRole("dialog", { name: locales.th.approvals.confirm.title })).toBeTruthy();
    expect(screen.getByRole("img", { name: "สลิปของนุ่น" })).toBeTruthy();
  });
});

describe("the Trip home's review button", () => {
  const block = (slips: SlipToReview[], advances: number) => (
    <ApprovalsBlock
      slips={slips}
      advances={Array.from({ length: advances }, (_, i) => ({ advanceId: `a${i}`, title: "Ice", satang: 1000, payerName: "Beam", recordedAt: "2026-12-03T07:32:00.000Z" }))}
      today="2026-12-03"
      href="/trips/t1/approvals"
    />
  );
  it("English: the title row, the sub lines and the time are English", () => {
    inLocale("en", block([slip(), slip({ slipId: "s2", collection: null, isFromRemovedMember: true, memberName: "" })], 1));
    expect(heard()).toContain("3 to approve");
    expect(heard()).toContain("Noon's Slip");
    expect(heard()).toContain("Collection 1 · 14:32");
    expect(heard()).toContain("No Collection given");
    expect(heard()).toContain("Beam's Advance");
    expect(heard()).toContain("Ice · 14:32");
    expect(THAI.test(heard())).toBe(false);
  });

  it("English: a Slip from someone who left reads 'Slip from someone no longer in the Trip'", () => {
    inLocale("en", block([slip({ isFromRemovedMember: true, memberName: "" })], 0));
    expect(heard()).toContain("Slip from someone no longer in the Trip");
    expect(heard()).not.toContain("Trip's Slip");
  });

  it("Thai: a Slip from someone who left reads exactly as before, and a normal sender is unchanged", () => {
    inLocale("th", block([slip({ isFromRemovedMember: true, memberName: "" })], 0));
    expect(heard()).toContain("สลิปของคนที่ไม่ได้อยู่ในทริปแล้ว");
    cleanup();
    inLocale("en", block([slip()], 0));
    expect(heard()).toContain("Noon's Slip");
  });

  it("Thai: the title row, the sub lines and the time keep their Thai", () => {
    inLocale("th", block([slip({ memberName: "นุ่น" })], 1));
    expect(heard()).toContain(locales.th.approvals.homeRow.replace("{name}", "นุ่น"));
    expect(heard()).toContain("รอบที่\u00a01 · 14:32\u00a0น.");
    expect(THAI.test(heard())).toBe(true);
  });

  it.each([
    [1, 0, "Check Slip", "ตรวจสลิป"],
    [0, 1, "Check Advances", "ตรวจสำรองจ่าย"],
    [1, 1, "Check all", "ตรวจทั้งหมด"],
  ] as const)("%i Slip(s), %i Advance(s): English and Thai", (slips, advances, en, th) => {
    inLocale("en", block(slips ? [slip()] : [], advances));
    expect(screen.getByRole("link", { name: en })).toBeTruthy();
    cleanup();
    inLocale("th", block(slips ? [slip()] : [], advances));
    expect(screen.getByRole("link", { name: th })).toBeTruthy();
  });
});

describe("RejectSlipSheet", () => {
  it("English: the title, the quick picks, the field and the Slip picture are English", () => {
    inLocale("en", rejectSheet(slip()));
    expect(screen.getByRole("dialog", { name: "Slip didn't pass" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Noon's Slip" })).toBeTruthy();
    expect(THAI.test(heard())).toBe(false);
  });

  it("English, a Slip with no Collection: no Thai", () => {
    inLocale("en", rejectSheet(slip({ collection: null })));
    expect(THAI.test(heard())).toBe(false);
  });

  it("Thai", () => {
    inLocale("th", rejectSheet(slip({ memberName: "นุ่น" })));
    expect(screen.getByRole("dialog", { name: locales.th.approvals.rejectSheet.title })).toBeTruthy();
    expect(screen.getByRole("img", { name: "สลิปของนุ่น" })).toBeTruthy();
  });
});
