// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { C2, expense, payment } from "./fixtures.test-data";
import { PoolLogList } from "./pool-log-list";

afterEach(cleanup);

const rowTexts = () => screen.getAllByRole("listitem").map((li) => li.textContent);

describe("PoolLogList", () => {
  it("groups entries under a heading per Bangkok day, keeping the server's order", () => {
    render(
      <PoolLogList
        entries={[
          payment("e1", "นุ่น", "2027-01-15T10:00:00Z"),
          // 18:30 UTC on the 14th is the 15th in Thailand.
          payment("e2", "กาย", "2027-01-14T18:30:00Z"),
          payment("e3", "ต้น", "2027-01-03T05:00:00Z"),
        ]}
      />,
    );
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["15 ม.ค.", "3 ม.ค."]);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("says who paid which Collection, who confirmed it, the amount with its sign, and money in in words", () => {
    render(<PoolLogList entries={[payment("e1", "นุ่น", "2027-01-15T10:00:00Z")]} />);
    const row = screen.getByRole("listitem");
    expect(row.textContent).toContain("นุ่น จ่ายรอบที่\u00a01");
    expect(row.textContent).toContain("แพรยืนยันสลิป");
    expect(row.textContent).toContain("+฿10,000");
    expect(row.textContent).toContain("เงินเข้า");
  });

  it("strikes a voided payment's amount through and says so (SUC-56 M5)", () => {
    render(<PoolLogList entries={[payment("e1", "กาย", "2027-01-16T03:00:00Z", { via: "manual", method: "cash", isVoided: true })]} />);
    const row = screen.getByRole("listitem");
    expect(row.textContent).toContain("แพรบันทึกเอง · เงินสด · ยกเลิกแล้ว");
    expect(row.querySelector("del")?.textContent).toContain("฿10,000");
  });

  it("names a manual record with its method, a custom Collection name, the viewer and an edit", () => {
    render(
      <PoolLogList
        entries={[
          payment("e1", "กาย", "2027-01-16T03:00:00Z", { via: "manual", method: "cash", collection: C2, isEdited: true }),
          payment("e2", "นุ่น", "2027-01-16T02:00:00Z", { member: { memberId: "m3", displayName: "นุ่น", isViewer: true } }),
        ]}
      />,
    );
    const [manual, mine] = rowTexts();
    expect(manual).toContain("กาย จ่ายรอบที่\u00a02");
    expect(manual).toContain("ค่าที่พัก · แพรบันทึกเอง · เงินสด · แก้ไขแล้ว");
    expect(mine).toContain("นุ่น (ฉัน) จ่ายรอบที่\u00a01");
    // The default name is not repeated in the second line.
    expect(mine).not.toContain("เก็บเงินรอบที่ 1");
  });

  it("links a row when the server gives it an href", () => {
    render(<PoolLogList entries={[payment("e1", "นุ่น", "2027-01-15T10:00:00Z", { href: "/trips/t1/collections/c1" })]} />);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/trips/t1/collections/c1");
  });

  it("puts a Slip's eye beside the row's link, never inside it, and gives every row the same slot (SUC-117)", () => {
    render(
      <PoolLogList
        entries={[
          payment("e1", "นุ่น", "2027-01-15T10:00:00Z", { href: "/trips/t1/collections/c1", slipSrc: "/api/trips/t1/slips/s1/image" }),
          payment("e2", "กาย", "2027-01-15T09:00:00Z", { href: "/trips/t1/collections/c1", via: "manual", method: "cash" }),
        ]}
      />,
    );
    const [withSlip, byHand] = screen.getAllByRole("listitem");
    const eye = within(withSlip!).getByRole("button", { name: "ดูสลิปของนุ่น" });
    expect(eye.closest("a")).toBeNull();
    // The rest of the row still opens its Collection.
    expect(within(withSlip!).getByRole("link").getAttribute("href")).toBe("/trips/t1/collections/c1");
    expect(within(byHand!).queryByRole("button")).toBeNull();
    // Its arrow stands in the slot the eye takes (36px both).
    expect(byHand!.querySelector("svg.lucide-chevron-right")!.parentElement!.className).toContain("w-9");
    expect(eye.className).toContain("size-9");
  });

  it("looks as it did when the viewer may open none of the Slips (SUC-117)", () => {
    render(<PoolLogList entries={[payment("e1", "นุ่น", "2027-01-15T10:00:00Z", { href: "/x" })]} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link").querySelector("svg.lucide-chevron-right")!.parentElement!.tagName).toBe("A");
  });

  it("grouping none: one list with no day headings, the day leading each row's second line (Trip home)", () => {
    render(
      <PoolLogList
        grouping="none"
        entries={[
          payment("e1", "นุ่น", "2027-02-20T05:00:00Z"),
          payment("e2", "กาย", "2027-02-19T18:30:00Z", { via: "manual", method: "cash" }),
        ]}
      />,
    );
    expect(screen.queryAllByRole("heading")).toHaveLength(0);
    const [slip, manual] = rowTexts();
    expect(slip).toContain("20 ก.พ. · แพรยืนยันสลิป");
    // 18:30 UTC on the 19th is the 20th in Thailand.
    expect(manual).toContain("20 ก.พ. · แพรบันทึกเอง · เงินสด");
  });

  it("a Pool expense: its title, the category and how many share it, money out in sign and words", () => {
    render(
      <PoolLogList
        entries={[
          expense("x1", "ราเมนอิจิรัน", "2027-04-04T05:40:00Z", { href: "/trips/t1/expenses/x1" }),
          expense("x2", "แท็กซี่ไปชิบูย่า", "2027-04-04T02:15:00Z", {
            satang: 384_000,
            shareCount: 4,
            category: { categoryId: "transport", name: "เดินทาง" },
            isEdited: true,
          }),
        ]}
      />,
    );
    const [ramen, taxi] = rowTexts();
    expect(ramen).toBe("ราเมนอิจิรันอาหาร · หาร 6 คน−฿5,940เงินออก");
    expect(taxi).toBe("แท็กซี่ไปชิบูย่าเดินทาง · หาร 4 คน · แก้ไขแล้ว−฿3,840เงินออก");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/trips/t1/expenses/x1");
  });

  it("marks a Pool expense with neither a Receipt nor a waiver ขาดใบเสร็จ, after its title (SUC-21)", () => {
    render(
      <PoolLogList
        entries={[
          expense("x1", "ราเมนอิจิรัน", "2027-04-04T05:40:00Z", { isIncomplete: true }),
          expense("x2", "แท็กซี่", "2027-04-04T02:15:00Z", { isIncomplete: false }),
        ]}
      />,
    );
    const [ramen, taxi] = rowTexts();
    expect(ramen).toContain("ราเมนอิจิรัน ขาดใบเสร็จ");
    expect(taxi).not.toContain("ขาดใบเสร็จ");
  });

  it("renders nothing without entries", () => {
    const { container } = render(<PoolLogList entries={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
