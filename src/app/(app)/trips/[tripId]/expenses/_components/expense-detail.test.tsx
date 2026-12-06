// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { splitEqually } from "@/domain/split";
import { ExpenseDetail, type ExpenseDetailProps } from "./expense-detail";

afterEach(cleanup);

const MEMBERS = [
  { memberId: "m1", displayName: "ต้น" },
  { memberId: "m2", displayName: "กาย" },
  { memberId: "m3", displayName: "นุ่น", isViewer: true },
  { memberId: "m4", displayName: "มิ้นท์" },
];
const shares = (total: number, ids: string[]) =>
  splitEqually(total, ids).map(({ memberId, satang }) => ({ member: MEMBERS.find((m) => m.memberId === memberId)!, satang }));

const expense: ExpenseDetailProps["expense"] = {
  expenseId: "x4",
  title: "ราเมนอิจิรัน",
  satang: 396_000,
  spentOn: "2027-04-04",
  category: { categoryId: "food", name: "อาหาร", defaultKey: "food" },
  recordedBy: MEMBERS[2]!,
  recordedAt: "2027-04-04T05:40:00Z",
  isEdited: false,
  shares: shares(396_000, ["m1", "m2", "m3", "m4"]),
  chargedToAll: true,
};

const fact = (label: string) => screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent;

function renderDetail(props: Partial<ExpenseDetailProps> = {}) {
  render(<ExpenseDetail expense={expense} historyHref="/trips/t1/pool-log/history?record=x4" backHref="/trips/t1" {...props} />);
}

describe("ExpenseDetail", () => {
  it("shows what it was, the amount, and that it was taken from the Pool wallet", () => {
    renderDetail();
    expect(screen.getByRole("heading", { level: 1, name: "รายจ่าย" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "ราเมนอิจิรัน" })).toBeTruthy();
    expect(screen.getByText("จ่ายจากกองกลาง · อาหาร")).toBeTruthy();
    expect(screen.getByText("หักจากกองกลางแล้ว")).toBeTruthy();
    expect(fact("บันทึกโดย")).toBe("นุ่น (ฉัน) · 4 เม.ย. 12:40\u00a0น.");
    expect(fact("วันที่จ่าย")).toBe("4 เม.ย.");
    expect(fact("หมวด")).toBe("อาหาร");
    expect(fact("จ่ายจาก")).toBe("กองกลาง");
  });

  it("reads ทุกคน (N) while the expense is charged to every Member, and lists each share", () => {
    renderDetail();
    expect(fact("หารกับ")).toBe("ทุกคน (4)");
    expect(fact("คนละ")).toBe("฿990");
    const list = screen.getByRole("heading", { name: "ส่วนของแต่ละคน" }).closest("section")!;
    const rows = within(list).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual(["ต้น฿990", "กาย฿990", "นุ่น (ฉัน)฿990", "มิ้นท์฿990"]);
  });

  it("names the stored Members otherwise, with a satang range when the split is uneven", () => {
    renderDetail({ expense: { ...expense, satang: 100_001, shares: shares(100_001, ["m2", "m3"]), chargedToAll: false } });
    expect(fact("หารกับ")).toBe("กาย, นุ่น");
    expect(fact("คนละ")).toBe("฿500–฿500.01");
  });

  it("shows แก้ไขแล้ว only when edited, as a plain pill, and always offers the history link (SUC-73)", () => {
    renderDetail();
    expect(screen.queryByText("แก้ไขแล้ว")).toBeNull();
    expect(screen.getByRole("link", { name: "ดูประวัติการแก้ไขของรายการนี้" }).getAttribute("href")).toBe(
      "/trips/t1/pool-log/history?record=x4",
    );
    cleanup();
    renderDetail({ expense: { ...expense, isEdited: true, note: "รวมทิปแล้ว" } });
    // The pill looks like the status pill beside it, so it is not a link; the History link goes there.
    expect(screen.getByText("แก้ไขแล้ว").closest("a")).toBeNull();
    expect(screen.getByRole("link", { name: "ดูประวัติการแก้ไขของรายการนี้" })).toBeTruthy();
    expect(fact("หมายเหตุ")).toBe("รวมทิปแล้ว");
  });

  it("shows edit and delete only with manage", () => {
    renderDetail();
    expect(screen.queryByRole("link", { name: /แก้ไขรายจ่าย/ })).toBeNull();
    cleanup();
    renderDetail({ manage: { editHref: "/e", deleteHref: "/d" } });
    expect(screen.getByRole("link", { name: /แก้ไขรายจ่าย/ }).getAttribute("href")).toBe("/e");
    expect(screen.getByRole("link", { name: /ลบรายจ่าย/ }).getAttribute("href")).toBe("/d");
  });

  it("marks a Left member's share with the ออกจากทริปแล้ว pill", () => {
    const left = { memberId: "m5", displayName: "บอม", isLeft: true };
    const withLeft = [...expense.shares.slice(0, 3), { member: left, satang: 99_000 }];
    renderDetail({ expense: { ...expense, shares: withLeft, chargedToAll: false } });
    const list = screen.getByRole("heading", { name: "ส่วนของแต่ละคน" }).closest("section")!;
    const rows = within(list).getAllByRole("listitem");
    expect(rows[3]!.textContent).toBe("บอม ออกจากทริปแล้ว฿990");
    expect(within(list).getAllByText("ออกจากทริปแล้ว")).toHaveLength(1);
  });

  it("renders the receipt slot", () => {
    renderDetail({ receiptSlot: <p>receipt</p> });
    expect(screen.getByText("receipt")).toBeTruthy();
  });
});
