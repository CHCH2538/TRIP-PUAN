// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { splitEqually } from "@/domain/split";
import { DeleteSideExpenseSheet } from "./delete-side-expense-sheet";
import { SideExpenseDetail } from "./side-expense-detail";
import { SideExpensesScreen, SideExpensesSection } from "./side-expense-list";
import type { SideExpenseDetailData, SideExpenseFormAction, SideExpenseRowData } from "./types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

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

const beam = { memberId: "m3", displayName: "บีม", isViewer: true };
const prae = { memberId: "m4", displayName: "แพร" };
const activities = { categoryId: "activities", name: "กิจกรรม", defaultKey: "activities" as const };

const row = (over: Partial<SideExpenseRowData>): SideExpenseRowData => ({
  sideExpenseId: "s1",
  title: "ค่านวด",
  satang: 200_000,
  spentOn: "2027-04-04",
  category: activities,
  paidBy: beam,
  shareCount: 5,
  forViewer: { role: "paid", owedBackSatang: 160_000 },
  isEdited: false,
  href: "/trips/t1/side-expenses/s1",
  ...over,
});

describe("SideExpensesScreen", () => {
  it("shows an empty state with the add action for an open Trip", () => {
    render(<SideExpensesScreen rows={[]} backHref="/trips/t1" addHref="/trips/t1/side-expenses?side=new" />);
    expect(screen.getByRole("heading", { level: 1, name: "จ่ายแยก" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "ยังไม่มีจ่ายแยก" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "บันทึกจ่ายแยก" }).getAttribute("href")).toBe("/trips/t1/side-expenses?side=new");
  });

  it("says what each row means for the viewer in words", () => {
    render(
      <SideExpensesScreen
        rows={[
          row({}),
          row({ sideExpenseId: "s2", paidBy: prae, forViewer: { role: "share", satang: 40_000 }, isEdited: true }),
          row({ sideExpenseId: "s3", spentOn: "2027-04-03", paidBy: prae, forViewer: { role: "none" } }),
        ]}
        backHref="/trips/t1"
        addHref="/x"
      />,
    );
    expect(screen.getByText("ได้คืน ฿1,600")).toBeTruthy();
    expect(screen.getByText("ส่วนของฉัน ฿400")).toBeTruthy();
    expect(screen.getByText("ไม่ได้หาร")).toBeTruthy();
    expect(screen.getByText(/^จ่ายโดยบีม \(ฉัน\) · หาร 5\sคน$/)).toBeTruthy();
    expect(screen.getByText(/^จ่ายโดยแพร · หาร 5\sคน · แก้ไขแล้ว$/)).toBeTruthy();
    // Two days, two headings.
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
  });

  it("is read-only once the Trip is Closed", () => {
    render(<SideExpensesScreen rows={[row({})]} backHref="/trips/t1" addHref="/x" closed />);
    expect(screen.getByText("ทริปปิดแล้ว ดูได้อย่างเดียว")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "บันทึกจ่ายแยก" })).toBeNull();
  });
});

describe("SideExpensesSection", () => {
  it("links to the list and, while open, to the form", () => {
    render(<SideExpensesSection rows={[]} listHref="/trips/t1/side-expenses" addHref="/trips/t1/side-expenses?side=new" />);
    expect(screen.getByRole("heading", { name: "จ่ายแยก" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /ดูทั้งหมด/ }).getAttribute("href")).toBe("/trips/t1/side-expenses");
    expect(screen.getByRole("link", { name: "บันทึกจ่ายแยก" })).toBeTruthy();
  });
});

const detail: SideExpenseDetailData = {
  sideExpenseId: "s1",
  title: "ค่านวด",
  satang: 200_000,
  spentOn: "2027-04-04",
  category: activities,
  paidBy: beam,
  recordedAt: "2027-04-04T12:10:00Z",
  isEdited: false,
  shares: splitEqually(200_000, ["m1", "m3", "m4"]).map(({ memberId, satang }) => ({
    member: memberId === "m3" ? beam : memberId === "m4" ? prae : { memberId, displayName: "ต้น" },
    satang,
  })),
};

describe("SideExpenseDetail", () => {
  it("shows who owes the payer, in words, and the manage links for the recorder", () => {
    render(<SideExpenseDetail sideExpense={detail} manage={{ editHref: "/e", deleteHref: "/d" }} historyHref="/h" backHref="/b" />);
    expect(screen.getByText("จ่ายแยก ไม่ผ่านกองกลาง")).toBeTruthy();
    expect(screen.getByText("เงินตัวเอง ไม่ผ่านกองกลาง")).toBeTruthy();
    expect(screen.getAllByText("ต้องคืนคุณ")).toHaveLength(2);
    expect(screen.getByText("คนจ่าย", { selector: "span" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /แก้ไขจ่ายแยก/ }).getAttribute("href")).toBe("/e");
    expect(screen.getByRole("link", { name: /ลบจ่ายแยก/ }).getAttribute("href")).toBe("/d");
  });

  it("is read-only for other Members, and says who can change it", () => {
    render(<SideExpenseDetail sideExpense={{ ...detail, paidBy: prae }} historyHref="/h" backHref="/b" />);
    expect(screen.queryByRole("link", { name: /ลบจ่ายแยก/ })).toBeNull();
    expect(screen.getByText("เฉพาะแพรที่บันทึกรายการนี้แก้ไขหรือลบได้")).toBeTruthy();
    expect(screen.getAllByText("ต้องคืนแพร")).toHaveLength(2);
  });

  it("has no history link and a plain แก้ไขแล้ว pill while no Side expense history screen exists (SUC-73)", () => {
    render(<SideExpenseDetail sideExpense={{ ...detail, isEdited: true }} backHref="/b" />);
    const pill = screen.getByText("แก้ไขแล้ว");
    expect(pill.closest("a")).toBeNull();
    expect(screen.queryByRole("link", { name: /ดูประวัติการแก้ไข/ })).toBeNull();
  });

  it("locks once the Trip is Closed", () => {
    render(<SideExpenseDetail sideExpense={detail} manage={{ editHref: "/e", deleteHref: "/d" }} closed historyHref="/h" backHref="/b" />);
    expect(screen.queryByRole("link", { name: /แก้ไขจ่ายแยก/ })).toBeNull();
    expect(screen.getByText("ทริปปิดแล้ว แก้ไขหรือลบรายการนี้ไม่ได้")).toBeTruthy();
  });
});

describe("DeleteSideExpenseSheet", () => {
  function renderSheet(action: SideExpenseFormAction) {
    render(
      <DeleteSideExpenseSheet
        tripId="t1"
        sideExpense={{ sideExpenseId: "s1", title: "ค่านวด", satang: 200_000, shareCount: 5 }}
        action={action}
        closeHref="/trips/t1/side-expenses/s1"
      />,
    );
  }

  it("asks first, says the Pool wallet does not change, and posts the tripId", async () => {
    const action = vi.fn<SideExpenseFormAction>(async () => ({ ok: true, data: undefined }));
    renderSheet(action);
    expect(screen.getByRole("heading", { name: "ลบจ่ายแยก “ค่านวด”?" })).toBeTruthy();
    expect(screen.getByText(/กองกลางไม่เปลี่ยน/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ลบรายการนี้" }));
    });
    expect(action.mock.calls[0]![1].get("tripId")).toBe("t1");
  });

  it("only offers to close when the viewer may not delete it", async () => {
    renderSheet(async () => ({ ok: false, error: "forbidden" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ลบรายการนี้" }));
    });
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("alert").textContent).toContain("เฉพาะคนที่บันทึกเท่านั้น");
    expect(within(dialog).queryByRole("button", { name: "ลบรายการนี้" })).toBeNull();
    expect(within(dialog).getByRole("link", { name: "ปิด" })).toBeTruthy();
  });
});
