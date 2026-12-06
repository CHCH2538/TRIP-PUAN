// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CollectionDues, focusCollection, type CollectionDuesProps } from "./collection-dues";
import { NAMES, collection, whoPaid } from "./home-fixtures";

afterEach(cleanup);

function renderDues(props: Partial<CollectionDuesProps> = {}) {
  return render(
    <CollectionDues
      collections={[]}
      moneyHolderName="แพร"
      canCreateCollection={false}
      newCollectionHref="/trips/t1/collections/new"
      inviteHref="/trips/t1/invite"
      {...props}
    />,
  );
}

describe("CollectionDues", () => {
  it("gives the first Collection I owe the primary pay button and a later one a pay-early button", () => {
    renderDues({ collections: [collection(1), collection(2, { owedSatang: 500_000, remainingSatang: 500_000 })] });
    const pay = screen.getByRole("link", { name: "จ่าย ฿10,000" });
    expect(pay.getAttribute("href")).toBe("/trips/t1/collections/c1/pay");
    expect(pay.className).toContain("shadow-offset");
    const early = screen.getByRole("link", { name: "จ่ายรอบที่\u00a02 ก่อน ฿5,000" });
    expect(early.className).toContain("rounded-full");
  });

  it("says each of my statuses in words", () => {
    renderDues({
      collections: [
        collection(1, { status: "waiting", slipSentOn: "2027-01-03" }),
        collection(2, { status: "partial", paidSatang: 300_000, remainingSatang: 200_000, owedSatang: 500_000 }),
        collection(3, { status: "paid", paidSatang: 1_200_000, remainingSatang: 0, paidVia: "manual", confirmedByName: "แพร", confirmedOn: "2027-01-16" }),
        collection(4, { status: "exempt", owedSatang: 0, remainingSatang: 0 }),
      ],
    });
    expect(screen.getByText("รอคนถือเงินตรวจ")).toBeTruthy();
    expect(screen.getByText("ส่งสลิปแล้ว 3 ม.ค. · แพรเป็นคนตรวจ")).toBeTruthy();
    expect(screen.getByText("เหลือ ฿2,000")).toBeTruthy();
    expect(screen.getByText("จ่ายแล้ว ฿3,000")).toBeTruthy();
    expect(screen.getByRole("link", { name: "จ่ายที่เหลือ ฿2,000" })).toBeTruthy();
    expect(screen.getByText("แพรบันทึกเอง 16 ม.ค.")).toBeTruthy();
    expect(screen.getByText("เกินมา ฿2,000 เก็บไว้ในยอด")).toBeTruthy();
    expect(screen.getByText("ไม่ต้องจ่ายรอบนี้")).toBeTruthy();
    // No pay button for a waiting Slip.
    expect(screen.queryByRole("link", { name: "จ่าย ฿10,000" })).toBeNull();
  });

  it("shows a rejected Slip with the Money holder's reason and a new-Slip action", () => {
    renderDues({ collections: [collection(1, { rejection: { byName: "แพร", reason: "ชื่อบัญชีไม่ใช่แพร" } })] });
    expect(screen.getByText("สลิปไม่ผ่าน")).toBeTruthy();
    expect(screen.getByText("“ชื่อบัญชีไม่ใช่แพร”")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ส่งสลิปใหม่" }).getAttribute("href")).toBe("/trips/t1/collections/c1/slip");
  });

  it("gives a Left member (SUC-26) their statuses but no pay or new-Slip action: the Money holder records it", () => {
    renderDues({
      viewOnly: true,
      collections: [collection(1), collection(2, { rejection: { byName: "แพร", reason: "ชื่อบัญชีไม่ใช่แพร" } })],
    });
    expect(screen.getAllByText("ยังไม่จ่าย").length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "จ่าย ฿10,000" })).toBeNull();
    expect(screen.queryAllByRole("link").every((a) => !a.getAttribute("href")?.match(/\/(pay|slip)$/))).toBe(true);
    expect(screen.queryByRole("link", { name: "ส่งสลิปใหม่" })).toBeNull();
  });

  it("tells a Left member who still owes to pay the Money holder directly, in place of the pay action", () => {
    const note = "จ่ายให้แพรโดยตรง แล้วแพรจะบันทึกให้";
    renderDues({ viewOnly: true, collections: [collection(1)] });
    expect(screen.getByText(note)).toBeTruthy();
    cleanup();
    renderDues({ viewOnly: true, collections: [collection(1, { status: "partial", paidSatang: 300_000, remainingSatang: 700_000 })] });
    expect(screen.getByText(note)).toBeTruthy();
  });

  it("gives a Left member no pay note once paid in full, while a Slip waits, or with no Money holder name", () => {
    const paid = collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0, paidVia: "manual", confirmedOn: "2027-01-16" });
    const waiting = collection(2, { status: "waiting", slipSentOn: "2027-01-03" });
    renderDues({ viewOnly: true, collections: [paid, waiting] });
    expect(screen.queryByText(/โดยตรง/)).toBeNull();
    cleanup();
    renderDues({ viewOnly: true, moneyHolderName: " ", collections: [collection(1)] });
    expect(screen.queryByText(/โดยตรง|\{name\}/)).toBeNull();
    cleanup();
    // Not for a Member who hasn't left: they get the pay action.
    renderDues({ collections: [collection(1)] });
    expect(screen.queryByText(/โดยตรง/)).toBeNull();
  });

  it("keeps paying early secondary while the due Collection waits for the Money holder", () => {
    renderDues({ collections: [collection(1, { status: "waiting" }), collection(2, { owedSatang: 500_000, remainingSatang: 500_000 })] });
    expect(screen.getByRole("link", { name: "จ่ายรอบที่\u00a02 ก่อน ฿5,000" }).className).toContain("rounded-full");
  });

  it("marks an overdue Collection with words and an icon", () => {
    renderDues({ collections: [collection(1, {}, { isOverdue: true })] });
    expect(screen.getByText("เลยกำหนด")).toBeTruthy();
  });

  it("makes the whole due box one link to its Collection, named by its own text and the paid count (SUC-70)", () => {
    renderDues({ collections: [collection(1), collection(2, {}, { paidCount: 2 })] });
    const box = screen.getByRole("link", { name: "เก็บเงินรอบที่ 1 · ภายใน 15 ม.ค. ฿10,000 ยังไม่จ่าย· จ่ายแล้ว 4 จาก 6 คน" });
    expect(box.getAttribute("href")).toBe("/trips/t1/collections/c1");
    expect(box.getAttribute("role")).toBeNull();
    expect(box.getAttribute("aria-label")).toBeNull();
    // A chevron says it opens, and it lifts and presses like a Trip tile on My Trips.
    expect(box.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    expect(box.className).toContain("hover:shadow-hard");
    expect(box.className).toContain("active:shadow-none");
    expect(screen.getByRole("link", { name: /^เก็บเงินรอบที่ 2 .*· จ่ายแล้ว 2 จาก 6 คน$/ }).getAttribute("href")).toBe("/trips/t1/collections/c2");
  });

  it("keeps the pay button outside the box link, with nothing interactive nested in the box", () => {
    renderDues({ collections: [collection(1, {}, { isEarly: false })] });
    const box = screen.getByRole("link", { name: /^เก็บเงินรอบที่ 1/ });
    const pay = screen.getByRole("link", { name: "จ่าย ฿10,000" });
    expect(box.contains(pay)).toBe(false);
    expect(box.querySelector("a, button")).toBeNull();
  });

  it("shows who has paid as plain text, so each Collection is one tab stop, not two", () => {
    renderDues({ collections: [collection(1), collection(2, {}, { paidCount: 2 })] });
    expect(screen.queryAllByRole("link", { name: /^จ่ายแล้ว \d จาก 6 คน/ })).toEqual([]);
    const count = screen.getAllByText("จ่ายแล้ว 4 จาก 6 คน").find((el) => !el.closest("a"))!;
    expect(count.closest("a")).toBeNull();
    // The row keeps its 44px height so nothing below moves.
    expect(count.closest(".min-h-11")).not.toBeNull();
    const list = screen.getAllByRole("list")[0]!;
    const toDetail = within(list).getAllByRole("link").filter((a) => a.getAttribute("href") === "/trips/t1/collections/c1");
    expect(toDetail).toHaveLength(1);
  });

  it("makes an exempt Collection's solid box the link too, with its chevron", () => {
    renderDues({ collections: [collection(1, { status: "exempt", owedSatang: 0, remainingSatang: 0 })] });
    const box = screen.getByRole("link", { name: "เก็บเงินรอบที่ 1 · ภายใน 15 ม.ค. ไม่ต้องจ่ายรอบนี้· จ่ายแล้ว 4 จาก 6 คน" });
    expect(box.getAttribute("href")).toBe("/trips/t1/collections/c1");
    // A tappable card: a solid 2px border (a left rule alone reads as a note, not a tap target).
    expect(box.className).toContain("border-2");
    expect(box.className).not.toMatch(/border-l-4|border-dashed/);
    expect(box.className).toContain("active:shadow-none");
    expect(box.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });

  it("lets a Left member open the Collection from the box, still with no pay action", () => {
    renderDues({ viewOnly: true, collections: [collection(1)] });
    expect(screen.getByRole("link", { name: /^เก็บเงินรอบที่ 1/ }).getAttribute("href")).toBe("/trips/t1/collections/c1");
  });

  it("follows the first Collection with Members still to pay in the who-paid grid, status in text", () => {
    const paidUp = collection(1, {}, { paidCount: 6 });
    renderDues({ collections: [paidUp, collection(2)] });
    const grid = screen.getByRole("heading", { name: "ใครจ่ายแล้ว · เก็บเงินรอบที่ 2" }).closest("section")!;
    const items = within(grid).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toContain("ต้น จ่ายแล้ว");
    expect(items).toContain("กาย ยังไม่จ่าย");
    expect(items).toContain("นุ่น (ฉัน) ยังไม่จ่าย");
  });

  it("shows partial and waiting payers in words under their names, not as unpaid (C-23)", () => {
    const members = whoPaid(["ต้น"], NAMES, ["กาย"]).map((m) => (m.displayName === "บอม" ? { ...m, status: "partial" as const } : m));
    renderDues({ collections: [collection(1, {}, { paidCount: 1, members })] });
    const grid = screen.getByRole("heading", { name: "ใครจ่ายแล้ว · เก็บเงินรอบที่ 1" }).closest("section")!;
    // The cell shows the short "ไม่ครบ" so it fits one line at 375px; screen readers hear the full term.
    const short = within(grid).getByText("ไม่ครบ");
    expect(short.getAttribute("aria-hidden")).toBe("true");
    expect(within(grid).getByText("จ่ายบางส่วน").className).toContain("sr-only");
    const line = short.parentElement!;
    expect(line.className).not.toContain("sr-only");
    expect(line.closest("li")?.textContent).toBe("บอมไม่ครบ จ่ายบางส่วน");
    expect(within(grid).getByText("รอตรวจ").className).not.toContain("sr-only");
    // The name alone is clamped, so a long name never pushes the status line out of sight.
    expect(line.previousElementSibling?.className).toContain("line-clamp-2");
  });

  it("names its see-all link after the section, so it differs from the other ดูทั้งหมด links (C-19)", () => {
    renderDues({ collections: [collection(1)] });
    expect(screen.getByRole("link", { name: "ดูทั้งหมด ใครจ่ายแล้ว · เก็บเงินรอบที่ 1" })).toBeTruthy();
  });

  it("picks the last Collection when everyone has paid", () => {
    const a = collection(1, {}, { paidCount: 6 });
    const b = collection(2, {}, { paidCount: 6 });
    expect(focusCollection([a, b])).toBe(b);
    expect(focusCollection([])).toBeUndefined();
  });

  it("offers the Trip creator or Money holder to start a Collection when there is none", () => {
    renderDues({ canCreateCollection: true });
    expect(screen.getByRole("heading", { name: "ยังไม่มีรอบเก็บเงิน" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "เริ่มเก็บเงิน" }).getAttribute("href")).toBe("/trips/t1/collections/new");
    expect(screen.getByRole("link", { name: "ชวนเพื่อน" }).getAttribute("href")).toBe("/trips/t1/invite");
  });

  it("tells a Member to wait when there is no Collection, with no buttons", () => {
    renderDues({ canCreateCollection: false });
    expect(screen.getByText(/รอคนสร้างทริปหรือคนถือเงินเริ่มเก็บเงิน/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
