// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StringsProvider } from "@/strings/client";
import { en } from "@/strings/en";
import { OutsidePool, PoolRounds, type PoolRound } from "./pool-tab-sections";

afterEach(cleanup);

const rounds: PoolRound[] = [
  { collectionId: "c1", name: "เก็บเงินรอบที่ 1", dueDate: "2027-01-15", paidCount: 5, memberCount: 6, href: "/trips/t1/collections/c1" },
  { collectionId: "c2", name: "ค่าที่พัก", dueDate: "2027-02-01", paidCount: 0, memberCount: 6, href: "/trips/t1/collections/c2" },
];

describe("PoolRounds", () => {
  it("lists a Collection per row, with its date and who has paid, linking to its page", () => {
    render(<PoolRounds rounds={rounds} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("รอบเก็บเงิน");
    const [first, second] = screen.getAllByRole("link");
    expect(first!.getAttribute("href")).toBe("/trips/t1/collections/c1");
    expect(first!.textContent).toContain("เก็บเงินรอบที่ 1 · 15 ม.ค.");
    expect(first!.textContent).toContain("จ่ายแล้ว 5 จาก 6\u00a0คน");
    // A Collection the Trip creator named keeps its name.
    expect(second!.textContent).toContain("ค่าที่พัก · 1 ก.พ.");
  });

  it("shows the head link to a new Collection only when given its href", () => {
    render(<PoolRounds rounds={rounds} />);
    expect(screen.queryByRole("link", { name: "เก็บเงินรอบใหม่" })).toBeNull();
    cleanup();
    render(<PoolRounds rounds={rounds} newHref="/trips/t1/collections/new" />);
    expect(screen.getByRole("link", { name: "เก็บเงินรอบใหม่" }).getAttribute("href")).toBe("/trips/t1/collections/new");
  });

  it("says so when there is no Collection yet, and the head link still shows for whoever may start one", () => {
    render(<PoolRounds rounds={[]} newHref="/trips/t1/collections/new" />);
    expect(screen.getByText("ยังไม่มีรอบเก็บเงิน")).toBeTruthy();
    expect(screen.getByRole("link", { name: "เก็บเงินรอบใหม่" })).toBeTruthy();
  });

  it("speaks English", () => {
    render(
      <StringsProvider locale="en" strings={en}>
        <PoolRounds rounds={[{ ...rounds[0]!, name: "Collection 1" }]} newHref="/n" />
      </StringsProvider>,
    );
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Collections");
    const row = screen.getByRole("link", { name: /Collection 1/ });
    expect(row.textContent).toContain("Collection 1 · 15 Jan");
    expect(row.textContent).toContain("5 of 6 paid");
    expect(screen.getByRole("link", { name: "New Collection" })).toBeTruthy();
  });
});

describe("OutsidePool", () => {
  it("links จ่ายแยก with its count and สำรองจ่ายของฉัน, each to its list", () => {
    render(<OutsidePool sideCount={3} sideHref="/trips/t1/side-expenses" advancesHref="/trips/t1/advances" />);
    const list = screen.getByRole("list");
    const [side, advances] = within(list).getAllByRole("link");
    expect(side!.getAttribute("href")).toBe("/trips/t1/side-expenses");
    expect(side!.textContent).toContain("จ่ายแยก");
    expect(side!.textContent).toContain("3 รายการ");
    expect(advances!.getAttribute("href")).toBe("/trips/t1/advances");
    expect(advances!.textContent).toContain("สำรองจ่ายของฉัน");
  });

  it("speaks English, with the Side expense count in the singular and the plural", () => {
    const view = (n: number) => (
      <StringsProvider locale="en" strings={en}>
        <OutsidePool sideCount={n} sideHref="/s" advancesHref="/a" />
      </StringsProvider>
    );
    const { rerender } = render(view(1));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Outside the Pool wallet");
    expect(screen.getByRole("link", { name: /Side expenses/ }).textContent).toContain("1 bill");
    rerender(view(2));
    expect(screen.getByRole("link", { name: /Side expenses/ }).textContent).toContain("2 bills");
    expect(screen.getByRole("link", { name: /My Advances/ })).toBeTruthy();
  });
});
