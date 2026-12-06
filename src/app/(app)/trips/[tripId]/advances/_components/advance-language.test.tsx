// @vitest-environment jsdom
// SUC-98: the Advance screens read the session's language (the StringsProvider the root layout sets),
// not the Thai catalogue directly. Each one is rendered in English and in Thai.
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { splitEqually } from "@/domain/split";
import { locales, type Locale } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { AdvanceCard, type AdvanceToReview } from "../../approvals/_components/advance-card";
import type { ExpenseCategory, ExpenseMember } from "../../expenses/_components/types";
import { AdvanceDetail } from "./advance-detail";
import { AdvanceForm } from "./advance-form";
import { approversLine, payerLabel } from "./advance-format";
import { AdvanceRow, AdvanceStatusPill, PaidBySwitch } from "./advance-row";
import { DeleteAdvanceSheet } from "./delete-advance-sheet";
import { MyAdvancesScreen, MyAdvancesSection } from "./my-advances";
import { PayBackAdvanceSheet } from "./pay-back-advance-sheet";
import { RejectAdvanceSheet } from "./reject-advance-sheet";
import type { Advance, AdvanceFormAction } from "./types";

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
// SUC-99: these tests assert the wording on screen, so they read the catalogue as written; the joined text
// is covered by src/strings/keep-together.test.tsx.
vi.mock("@/strings/keep-together", async (original) => ({ ...(await original<typeof import("@/strings/keep-together")>()), keepCatalogueTogether: <T,>(catalogue: T) => catalogue }));

afterEach(cleanup);

const inLocale = (locale: Locale, ui: ReactNode) =>
  render(
    <StringsProvider locale={locale} strings={locales[locale]}>
      {ui}
    </StringsProvider>,
  );

// Thai letters and marks (U+0E01 to U+0E7F) except the baht sign U+0E3F, which is currency, not language.
const THAI = new RegExp(`[${String.fromCharCode(0x0e01)}-${String.fromCharCode(0x0e3e)}${String.fromCharCode(0x0e40)}-${String.fromCharCode(0x0e7f)}]`);
const TON: ExpenseMember = { memberId: "m1", displayName: "Ton" };
const BEAM: ExpenseMember = { memberId: "m2", displayName: "Beam" };
const PRAE: ExpenseMember = { memberId: "m3", displayName: "Prae" };
const MEMBERS = [TON, BEAM, PRAE];
const DRINKS: ExpenseCategory = { categoryId: "drinks", name: "Drinks", defaultKey: "drinks" };

const ICE: Advance = {
  advanceId: "a1",
  title: "Ice",
  satang: 80_000,
  spentOn: "2027-04-04",
  category: DRINKS,
  paidBy: BEAM,
  recordedAt: "2027-04-04T09:12:00Z",
  isEdited: false,
  shares: splitEqually(80_000, MEMBERS.map((m) => m.memberId)).map(({ memberId, satang }) => ({
    member: MEMBERS.find((m) => m.memberId === memberId)!,
    satang,
  })),
  chargedToAll: true,
  decision: { status: "pending" },
};
const approved = (paid: number[] = []): Advance => ({
  ...ICE,
  decision: {
    status: "approved",
    decidedBy: PRAE,
    decidedAt: "2027-04-04T12:40:00Z",
    paybacks: paid.map((satang, i) => ({ paybackId: `p${i}`, satang, paidOn: "2027-04-05", method: "transfer", recordedBy: PRAE })),
  },
});
const detail = (advance: Advance, props: Partial<Parameters<typeof AdvanceDetail>[0]> = {}) => (
  <AdvanceDetail tripId="t1" advance={advance} approvers={{ kind: "holder", name: "Prae" }} historyHref="/h" backHref="/b" {...props} />
);

describe("advance-format helpers take the language they are given", () => {
  const en = locales.en.advances;
  const th = locales.th.advances;

  it("approversLine", () => {
    const holder = { kind: "holder", name: "Prae" } as const;
    expect(approversLine(en, holder, { form: true })).toBe(
      "Counts once Prae (Money holder) approves it. Then the Pool wallet owes you this amount, paid back at the Settlement.",
    );
    expect(approversLine(en, holder, { payerName: "Beam", mine: false })).toBe(
      "Not counted in anyone's Balance yet. Waiting for Prae (Money holder) to approve.",
    );
    expect(approversLine(en, { kind: "nobody" }, { form: true })).toBe("Can't be approved");
    expect(approversLine(th, holder, { payerName: "บีม", mine: false })).toBe("ยังไม่นับในยอดของใคร รอ Prae (คนถือเงิน) อนุมัติ");
  });

  it("payerLabel", () => {
    expect(payerLabel(en, { displayName: "Beam", isViewer: true })).toBe("Beam (you)");
    expect(payerLabel(en, { displayName: "Beam" })).toBe("Beam");
    expect(payerLabel(th, { displayName: "บีม", isViewer: true })).toBe("บีม (ฉัน)");
  });
});

describe("AdvanceStatusPill", () => {
  it.each([
    ["pending", "Waiting for approval", "รออนุมัติ"],
    ["approved", "Approved", "อนุมัติแล้ว"],
    ["partlyPaidBack", "Partly paid back", "คืนแล้วบางส่วน"],
    ["paidBack", "Paid back", "คืนเงินแล้ว"],
    ["rejected", "Not approved", "ไม่อนุมัติ"],
  ] as const)("%s", (state, english, thai) => {
    expect(inLocale("en", <AdvanceStatusPill state={state} />).container.textContent).toBe(english);
    cleanup();
    expect(inLocale("th", <AdvanceStatusPill state={state} />).container.textContent).toBe(thai);
  });

  it("own money", () => {
    expect(inLocale("en", <AdvanceStatusPill state="approved" ownMoney />).container.textContent).toBe("Own money");
    cleanup();
    expect(inLocale("th", <AdvanceStatusPill state="approved" ownMoney />).container.textContent).toBe(locales.th.advances.detail.ownMoneyPill);
  });
});

describe("AdvanceRow", () => {
  it("English: the pill, the payer line and the split are English", () => {
    inLocale("en", <ul><AdvanceRow advance={{ ...ICE, shareCount: 3, state: "pending" }} href="/a1" /></ul>);
    const link = screen.getByRole("link");
    expect(link.textContent).toContain("Advance · Beam · Split 3 ways");
    expect(link.textContent).toContain("Waiting for approval");
    expect(link.textContent).not.toMatch(THAI);
  });

  it("Thai", () => {
    inLocale("th", <ul><AdvanceRow advance={{ ...ICE, shareCount: 3, state: "pending" }} href="/a1" /></ul>);
    expect(screen.getByRole("link").textContent).toContain("สำรองจ่าย · Beam · หาร 3 คน");
  });
});

describe("PaidBySwitch", () => {
  it("English", () => {
    inLocale("en", <PaidBySwitch current="pool" otherHref="/advance" />);
    const group = screen.getByRole("group", { name: "Who paid" });
    expect(within(group).getByText("Paid from the Pool wallet").closest("[aria-current]")).toBeTruthy();
    expect(within(group).getByRole("link", { name: "I paid with my own money" }).getAttribute("href")).toBe("/advance");
    expect(group.parentElement!.textContent).not.toMatch(THAI);
  });

  it("English, for the Money holder: Paid from, with the sub line", () => {
    inLocale("en", <PaidBySwitch current="own" otherHref="/pool" holder={{ settlementStarted: false }} />);
    const group = screen.getByRole("group", { name: "Paid from" });
    expect(within(group).getByRole("link", { name: "Pool wallet" })).toBeTruthy();
    expect(within(group).getByText("Own money")).toBeTruthy();
    expect(group.parentElement!.textContent).toContain("The Pool wallet owes you. Take it back until the Settlement starts");
    expect(group.parentElement!.textContent).not.toMatch(THAI);
  });

  it("Thai", () => {
    inLocale("th", <PaidBySwitch current="pool" otherHref="/advance" />);
    const group = screen.getByRole("group", { name: "ใครจ่าย" });
    expect(within(group).getByText("จ่ายจากกองกลาง").closest("[aria-current]")).toBeTruthy();
  });
});

describe("AdvanceDetail", () => {
  it("English, pending: no Thai anywhere on the screen", () => {
    const { container } = inLocale("en", detail({ ...ICE, isEdited: true }));
    const text = container.textContent!;
    expect(text).toContain("Advance · Drinks");
    expect(text).toContain("Waiting for approval");
    expect(text).toContain("Edited");
    expect(text).toContain("Not counted in anyone's Balance yet. Waiting for Prae (Money holder) to approve.");
    expect(text).toContain("Paid by");
    expect(text).toContain("Beam · Own money");
    expect(text).toContain("4 Apr");
    expect(text).toContain("Everyone (3)");
    expect(text).toContain("See this item's Change history");
    expect(text).not.toMatch(THAI);
  });

  it("English, approved and partly paid back: the explanation and the pay-back row", () => {
    const { container } = inLocale("en", detail(approved([50_000])));
    const text = container.textContent!;
    expect(text).toContain("Partly paid back");
    expect(text).toContain("฿500 paid back. The Pool wallet still owes Beam ฿300, paid back at the Settlement.");
    expect(text).toContain("Paid back before Settlement");
    expect(text).toContain("Prae paid back · Transfer");
    expect(text).toContain("Approved by");
    expect(text).not.toMatch(THAI);
  });

  it("English, own money: the pill, the explanation and the Receipt line", () => {
    const { container } = inLocale("en", detail({ ...approved(), ownMoney: true, hasNoReceipt: true }));
    const text = container.textContent!;
    expect(text).toContain("Own money");
    expect(text).toContain("Beam paid this with their own money while holding the Trip's money");
    expect(text).toContain("No Receipt · Beam hasn't attached one");
    expect(text).not.toMatch(THAI);
  });

  it("English, nobody can approve: the pill says so", () => {
    inLocale("en", detail(ICE, { approvers: { kind: "nobody" } }));
    expect(screen.getAllByText("Can't be approved").length).toBeGreaterThan(0);
  });

  it("Thai", () => {
    const { container } = inLocale("th", detail(ICE));
    expect(container.textContent).toContain("รออนุมัติ");
    expect(container.textContent).toContain("ยังไม่นับในยอดของใคร รอ Prae (คนถือเงิน) อนุมัติ");
    expect(container.textContent).toContain("4 เม.ย.");
  });
});

// SUC-98, the rest of the Advance screens: the form, the sheets, the approver's card and "My Advances".
const ok: AdvanceFormAction = async () => ({ ok: true, data: undefined });
const bodyText = () => document.body.textContent!;
const CATEGORIES: ExpenseCategory[] = [{ categoryId: "food", name: "Food", defaultKey: "food" }, DRINKS];

describe("AdvanceForm", () => {
  const base = {
    tripId: "t1",
    payer: { ...BEAM, isViewer: true },
    members: MEMBERS,
    categories: CATEGORIES,
    defaultCategoryId: "drinks",
    today: "2027-04-05",
    approvers: { kind: "holder" as const, name: "Prae" },
    closeHref: "/close",
    action: ok,
  };

  it("English: no Thai, with the approver line and the viewer's label", () => {
    inLocale("en", <AdvanceForm {...base} />);
    expect(bodyText()).toContain("Record Advance");
    expect(bodyText()).toContain("Beam (you)");
    expect(bodyText()).toContain("Counts once Prae (Money holder) approves it.");
    expect(bodyText()).toContain("Send for approval");
    expect(bodyText()).not.toMatch(THAI);
  });

  it("English, own money for the Money holder", () => {
    inLocale("en", <AdvanceForm {...base} ownMoney={{ settlementStarted: false }} poolExpenseHref="/pool" />);
    expect(bodyText()).toContain("Add expense");
    expect(bodyText()).not.toMatch(THAI);
  });

  it("Thai", () => {
    inLocale("th", <AdvanceForm {...base} />);
    expect(bodyText()).toContain(locales.th.advances.form.titleNew);
    expect(bodyText()).toContain(locales.th.advances.form.submitNew);
  });
});

describe("RejectAdvanceSheet", () => {
  const sheet = <RejectAdvanceSheet tripId="t1" advance={ICE} deciderName="Prae" action={ok} closeHref="/c" />;
  it("English", () => {
    inLocale("en", sheet);
    expect(bodyText()).toContain("Decline Advance");
    expect(bodyText()).toContain("Common reasons");
    expect(bodyText()).toContain("Decline and send reason");
    expect(bodyText()).not.toMatch(THAI);
  });
  it("Thai", () => {
    inLocale("th", sheet);
    expect(bodyText()).toContain(locales.th.advances.reject.title);
  });
});

describe("PayBackAdvanceSheet", () => {
  const sheet = <PayBackAdvanceSheet tripId="t1" advance={approved()} owedSatang={80_000} today="2027-04-05" action={ok} closeHref="/c" />;
  it("English: the title, the labels and the date under the field", () => {
    inLocale("en", sheet);
    expect(bodyText()).toContain("Pay Beam back");
    expect(bodyText()).toContain("Pool wallet owes Beam");
    expect(bodyText()).toContain("Date paid back");
    expect(bodyText()).toContain("5 Apr 2027");
    expect(bodyText()).not.toMatch(THAI);
  });
  it("Thai: the date keeps its Buddhist-era year", () => {
    inLocale("th", sheet);
    expect(bodyText()).toContain(locales.th.advances.payBack.dateLabel);
    expect(bodyText()).toContain("2570");
  });
});

describe("DeleteAdvanceSheet", () => {
  it("English, counted", () => {
    inLocale("en", <DeleteAdvanceSheet tripId="t1" advance={ICE} counted action={ok} closeHref="/c" />);
    expect(bodyText()).toContain("Delete Advance “Ice”?");
    expect(bodyText()).toContain("Beam's Balance drops by ฿800");
    expect(bodyText()).not.toMatch(THAI);
  });
  it("Thai", () => {
    inLocale("th", <DeleteAdvanceSheet tripId="t1" advance={ICE} counted={false} action={ok} closeHref="/c" />);
    expect(bodyText()).toContain(locales.th.advances.delete.confirm);
  });
});

describe("AdvanceCard and its approve and decline buttons", () => {
  const advance: AdvanceToReview = {
    advanceId: "a1",
    title: "Ice",
    satang: 80_000,
    categoryName: "Drinks",
    paidBy: BEAM,
    recordedAt: "2027-04-04T02:00:00Z",
    splitText: "Split 3 ways",
    hasReceipt: true,
  };
  const card = (hasReceipt: boolean) => (
    <AdvanceCard tripId="t1" advance={{ ...advance, hasReceipt }} today="2027-04-05" href="/a1" approveAction={ok} rejectHref="?reject=a1" canDecide />
  );
  it("English: the time, the buttons and the missing-Receipt line", () => {
    inLocale("en", card(false));
    expect(bodyText()).toContain("Recorded 4 Apr, 09:00");
    expect(bodyText()).toContain("No Receipt attached");
    expect(bodyText()).not.toMatch(THAI);
    cleanup();
    inLocale("en", card(true));
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Decline" })).toBeTruthy();
    expect(bodyText()).not.toMatch(THAI);
  });
  it("Thai", () => {
    inLocale("th", card(true));
    expect(screen.getByRole("button", { name: locales.th.advances.approve.submit })).toBeTruthy();
    expect(bodyText()).toContain("4 เม.ย.");
  });
});

describe("My Advances", () => {
  const rows = [{ advanceId: "a1", title: "Ice", satang: 80_000, paidBy: { ...BEAM, isViewer: true }, category: DRINKS, shareCount: 3, state: "pending" as const }];
  it("English: the section and the full list", () => {
    inLocale("en", <MyAdvancesSection rows={rows} hrefFor={(id) => `/a/${id}`} listHref="/mine" addHref="?advance=new" />);
    expect(bodyText()).toContain("My Advances");
    expect(bodyText()).toContain("Record Advance");
    expect(bodyText()).not.toMatch(THAI);
    cleanup();
    inLocale("en", <MyAdvancesScreen rows={[]} hrefFor={(id) => id} backHref="/t" addHref="?advance=new" />);
    expect(bodyText()).toContain("Paid for a Trip cost with your own money?");
    expect(bodyText()).not.toMatch(THAI);
  });
  it("Thai", () => {
    inLocale("th", <MyAdvancesSection rows={rows} hrefFor={(id) => `/a/${id}`} addHref="?advance=new" />);
    expect(bodyText()).toContain(locales.th.advances.mine.title);
    expect(bodyText()).toContain(locales.th.advances.mine.add);
  });
});
