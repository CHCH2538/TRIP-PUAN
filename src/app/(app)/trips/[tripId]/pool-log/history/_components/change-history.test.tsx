// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StringsProvider } from "@/strings/client";
import { en } from "@/strings/en";
import { C1, C2 } from "../../_components/fixtures.test-data";
import type { ChangeEntry } from "../../_components/types";
import { ChangeHistory } from "./change-history";

afterEach(cleanup);

const PRAE = { memberId: "m6", displayName: "แพร" };
const TON = { memberId: "m1", displayName: "ต้น", isViewer: true };
const GUY = { memberId: "m2", displayName: "กาย" };

const slipConfirmed: ChangeEntry = {
  changeId: "h1",
  at: "2027-01-15T07:32:00Z",
  actor: PRAE,
  action: "create",
  subject: { kind: "collectionPayment", recordId: "p1", member: { memberId: "m3", displayName: "นุ่น" }, collection: C1, via: "slip" },
  fields: [{ field: "amount", after: 1_000_000 }],
};
const manual: ChangeEntry = {
  changeId: "h2",
  at: "2027-01-15T03:00:00Z",
  actor: PRAE,
  action: "create",
  subject: { kind: "collectionPayment", recordId: "p2", member: GUY, collection: C1, via: "manual" },
  fields: [
    { field: "amount", after: 500_000 },
    { field: "method", after: "cash" },
    { field: "receivedDate", after: "2027-01-15" },
  ],
};
const edited: ChangeEntry = {
  changeId: "h3",
  at: "2027-01-10T05:00:00Z",
  actor: TON,
  action: "edit",
  subject: { kind: "collection", recordId: "c2", collection: C2 },
  fields: [
    { field: "memberAmount", member: GUY, before: 500_000, after: 1_000_000 },
    { field: "dueDate", before: "2027-03-01", after: "2027-03-15" },
    { field: "note", after: "รวมค่ามัดจำ" },
  ],
};
const deleted: ChangeEntry = {
  changeId: "h4",
  at: "2027-01-09T05:00:00Z",
  actor: TON,
  action: "delete",
  subject: { kind: "collection", recordId: "c3", collection: { collectionId: "c3", collectionNumber: 3, name: "เก็บเงินรอบที่ 3" } },
  fields: [{ field: "amount", before: 300_000 }],
  reason: "เปิดซ้ำกับรอบที่ 2",
};

const expenseEdited: ChangeEntry = {
  changeId: "x2",
  at: "2027-04-04T09:30:00Z",
  actor: TON,
  action: "edit",
  subject: { kind: "poolExpense", recordId: "x3", title: "แท็กซี่ไปชิบูย่า" },
  fields: [
    { field: "title", before: "แท็กซี่", after: "แท็กซี่ไปชิบูย่า" },
    { field: "category", before: "อื่นๆ", after: "เดินทาง" },
    { field: "chargedTo", before: "all", after: ["นุ่น", "บอม", "กาย"] },
    { field: "spentOn", before: "2027-04-03", after: "2027-04-04" },
  ],
};
const expenseCreated: ChangeEntry = {
  changeId: "x1",
  at: "2027-04-04T05:40:00Z",
  actor: GUY,
  action: "create",
  subject: { kind: "poolExpense", recordId: "x4", title: "ราเมนอิจิรัน" },
  fields: [
    { field: "amount", after: 594_000 },
    { field: "chargedTo", after: "all" },
  ],
};
const expenseDeleted: ChangeEntry = {
  ...expenseCreated,
  changeId: "x0",
  action: "delete",
  fields: [{ field: "amount", before: 594_000 }],
};

const tripDetails = (changeId: string, change: Extract<ChangeEntry["subject"], { kind: "tripDetails" }>["change"], actor: ChangeEntry["actor"] = TON): ChangeEntry => ({
  changeId,
  at: "2027-01-08T05:00:00Z",
  actor,
  action: "edit",
  subject: { kind: "tripDetails", recordId: "t1", change },
  fields: [],
});
const renamed = tripDetails("d1", { detail: "name", before: "ญี่ปุ่น", after: "เที่ยวโตเกียว" }, PRAE);
const destinationChanged = tripDetails("d2", { detail: "destination", before: "Tokyo", after: "โอซาก้า" });
const datesChanged = tripDetails("d3", {
  detail: "dates",
  before: { startDate: "2027-04-03", endDate: "2027-04-07" },
  after: { startDate: "2027-04-02", endDate: "2027-04-02" },
});

/** SUC-89: an Itinerary item ต้น's AI app deleted, with everything it held. */
const itineraryDeleted: ChangeEntry = {
  changeId: "i1",
  at: "2027-01-07T05:00:00Z",
  actor: TON,
  action: "delete",
  subject: { kind: "itineraryItem", recordId: "it1", title: "ซูชิ" },
  fields: [
    { field: "itemDate", before: "2027-04-04" },
    { field: "itemTime", before: "19:00" },
    { field: "title", before: "ซูชิ" },
    { field: "note", before: "จองไว้ 6 คน" },
    { field: "mapUrl", before: "https://maps.example/sushi" },
  ],
  via: "claude.ai",
};

/** SUC-89: the same item, edited through ต้น's AI app before that: the time cleared, the title and note replaced. Named by the title it had. */
const itineraryEdited: ChangeEntry = {
  changeId: "i0",
  at: "2027-01-07T04:00:00Z",
  actor: TON,
  action: "edit",
  subject: { kind: "itineraryItem", recordId: "it1", title: "ราเมน" },
  fields: [
    { field: "itemDate", before: "2027-04-03", after: "2027-04-04" },
    { field: "itemTime", before: "18:00" },
    { field: "title", before: "ราเมน", after: "ซูชิ" },
    { field: "note", after: "จองไว้ 6 คน" },
  ],
  via: "claude.ai",
};

const items = () => screen.getAllByRole("listitem").filter((li) => li.querySelector("p"));

describe("ChangeHistory", () => {
  it("says it is read-only and the same for everyone, then groups changes by day", () => {
    render(<ChangeHistory changes={[slipConfirmed, manual, edited, deleted]} />);
    expect(screen.getByText("ทุกการเพิ่ม แก้ไข และลบในทริปนี้ ทั้งรายการเงิน สมาชิก ลิงก์เชิญ และรายละเอียดทริป รวมถึงรายการในกำหนดการที่แก้หรือลบผ่านแอป AI ประวัตินี้แก้ไขหรือลบไม่ได้")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["15 ม.ค.", "10 ม.ค.", "9 ม.ค."]);
    expect(screen.queryByRole("button")).toBeNull();
    // A note carries a left rule, not a boxed outline that reads like a field or a card (SUC-74).
    const note = screen.getByText(/ประวัตินี้แก้ไขหรือลบไม่ได้/).closest("p")!;
    expect(note.className).toContain("border-l-4");
    expect(note.className).not.toMatch(/border-2|border-dashed/);
  });

  it("names who did what to whose record, with the time", () => {
    render(<ChangeHistory changes={[slipConfirmed, manual, edited, deleted]} />);
    const titles = items().map((li) => li.querySelector("p")?.textContent);
    expect(titles).toEqual([
      "แพร ยืนยันสลิปของนุ่น",
      "แพร บันทึกการจ่ายของกาย",
      "ต้น (ฉัน) แก้ไขเก็บเงินรอบที่\u00a02",
      "ต้น (ฉัน) ลบเก็บเงินรอบที่\u00a03",
    ]);
    expect(items()[0]?.textContent).toContain("14:32\u00a0น.");
    // A custom Collection name leads the second line.
    expect(items()[2]?.textContent).toContain("ค่าที่พัก · 12:00\u00a0น.");
  });

  it("names the AI app's host a change came through (SUC-90) after its time, and nothing on the others", () => {
    render(<ChangeHistory changes={[{ ...manual, via: "chatgpt.com" }, slipConfirmed]} />);
    expect(items()[0]?.textContent).toContain("น.ผ่าน chatgpt.com");
    expect(items()[1]?.textContent).not.toContain("ผ่าน");
  });

  it("an Itinerary item edited through an AI app: who, the app, and each changed field before and after, blank for an empty one (SUC-89)", () => {
    render(<ChangeHistory changes={[itineraryEdited]} recordFilter={{ subject: itineraryEdited.subject, clearHref: "/trips/t1/pool-log/history" }} />);
    const row = items()[0]!;
    expect(row.querySelector("p")?.textContent).toBe("ต้น (ฉัน) แก้ไข “ราเมน” ในกำหนดการ");
    expect(row.textContent).toContain("น.ผ่าน claude.ai");
    for (const line of ["วัน จาก 3 เม.ย. เป็น 4 เม.ย.", "เวลา จาก 18:00 เป็น ว่าง", "รายการ จาก ราเมน เป็น ซูชิ", "หมายเหตุ จาก ว่าง เป็น จองไว้ 6 คน"]) {
      expect(within(row).getByText(line).classList.contains("sr-only")).toBe(true);
    }
    // Four changed fields, four lines: the map link is no line of an edit.
    expect(row.querySelectorAll("del")).toHaveLength(4);
    expect(row.querySelector("a")).toBeNull();
    // The same filter label as the delete row: one item, one record.
    expect(screen.getByText("เฉพาะ: กำหนดการ “ราเมน”")).toBeTruthy();
    cleanup();

    render(
      <StringsProvider locale="en" strings={en}>
        <ChangeHistory changes={[itineraryEdited]} />
      </StringsProvider>,
    );
    expect(items()[0]?.querySelector("p")?.textContent).toBe("ต้น (you) edited “ราเมน” in the Itinerary");
  });

  it("an Itinerary item deleted through an AI app: who, the app, and all it held, so a person can add it back; its link is text, never pressable (SUC-89)", () => {
    render(<ChangeHistory changes={[itineraryDeleted]} recordFilter={{ subject: itineraryDeleted.subject, clearHref: "/trips/t1/pool-log/history" }} />);
    const row = items()[0]!;
    expect(row.querySelector("p")?.textContent).toBe("ต้น (ฉัน) ลบ “ซูชิ” ออกจากกำหนดการ");
    expect(within(row).getByText("ลบแล้ว")).toBeTruthy();
    expect(row.textContent).toContain("น.ผ่าน claude.ai");
    for (const line of ["วัน ก่อนลบ 4 เม.ย.", "เวลา ก่อนลบ 19:00", "รายการ ก่อนลบ ซูชิ", "หมายเหตุ ก่อนลบ จองไว้ 6 คน", "ลิงก์แผนที่ ก่อนลบ https://maps.example/sushi"]) {
      expect(within(row).getByText(line).classList.contains("sr-only")).toBe(true);
    }
    expect(row.querySelector("a")).toBeNull();
    expect(screen.getByText("เฉพาะ: กำหนดการ “ซูชิ”")).toBeTruthy();
    cleanup();

    render(
      <StringsProvider locale="en" strings={en}>
        <ChangeHistory changes={[itineraryDeleted]} />
      </StringsProvider>,
    );
    expect(items()[0]?.querySelector("p")?.textContent).toBe("ต้น (you) deleted “ซูชิ” from the Itinerary");
    expect(screen.getByText("Map link before it was deleted: https://maps.example/sushi")).toBeTruthy();
  });

  // SUC-106: the Trip creator lowered amounts. An edit that changed only amounts is titled so; a new
  // Collection has the same field shape but is a "create".
  describe("a lowered amount (SUC-106)", () => {
    const lowered: ChangeEntry = {
      changeId: "l1",
      at: "2027-01-12T07:05:00Z",
      actor: TON,
      action: "edit",
      subject: { kind: "collection", recordId: "c2", collection: C2 },
      fields: [
        { field: "amount", before: 400_000, after: 300_000 },
        { field: "memberAmount", member: GUY, before: 350_000, after: 300_000 },
      ],
    };
    const toZero: ChangeEntry = {
      ...lowered,
      changeId: "l2",
      fields: [{ field: "memberAmount", member: GUY, before: 400_000, after: 0 }],
    };
    const created: ChangeEntry = { ...lowered, changeId: "l3", action: "create", fields: [{ field: "amount", after: 400_000 }] };
    const renamed: ChangeEntry = { ...lowered, changeId: "l4", fields: [{ field: "amount", before: 400_000, after: 300_000 }, { field: "dueDate", before: "2027-03-01", after: "2027-03-15" }] };
    const titles = () => items().map((li) => li.querySelector("p")?.textContent);

    it("titles an edit of amounts only as lowered, and shows each before and after", () => {
      render(<ChangeHistory changes={[lowered]} />);
      expect(titles()).toEqual(["ต้น (ฉัน) ลดจำนวนเงินในเก็บเงินรอบที่\u00a02"]);
      const rows = items()[0]!.querySelectorAll("ul li");
      expect([...rows].map((r) => r.textContent)).toEqual([
        expect.stringContaining("จาก ฿4,000 เป็น ฿3,000"),
        expect.stringContaining("จาก ฿3,500 เป็น ฿3,000"),
      ]);
      expect(screen.getByText("เงินต่อคน")).toBeTruthy();
      expect(screen.getByText("กายต้องจ่าย")).toBeTruthy();
    });

    it("says ฿0 (ไม่ต้องจ่าย) for a Member lowered to nothing, and says it to screen readers too", () => {
      render(<ChangeHistory changes={[toZero]} />);
      const line = items()[0]!.querySelector("ul li")!;
      expect(line.textContent).toContain("กายต้องจ่าย จาก ฿4,000 เป็น ฿0 (ไม่ต้องจ่าย)");
      expect(line.querySelector("ins")?.textContent).toContain("฿0 (ไม่ต้องจ่าย)");
    });

    it("keeps ฿0 plain where a Member was not lowered to nothing, and for a Collection amount", () => {
      render(<ChangeHistory changes={[{ ...toZero, fields: [{ field: "memberAmount", member: GUY, before: 0, after: 300_000 }] }]} />);
      expect(document.body.textContent).not.toContain("ไม่ต้องจ่าย)");
    });

    it("a new Collection is never titled lowered, and an edit that changed more than amounts is a plain edit", () => {
      render(<ChangeHistory changes={[created, renamed]} />);
      const shown = titles().join("|");
      expect(shown).not.toContain("ลดจำนวนเงิน");
      expect(shown).toContain("เริ่ม");
      expect(shown).toContain("แก้ไข");
    });

    it("words it in English", () => {
      render(
        <StringsProvider strings={en} locale="en">
          <ChangeHistory changes={[lowered, toZero]} />
        </StringsProvider>,
      );
      expect(titles()[0]).toBe("ต้น (you) lowered the amount in Collection 2");
      expect(items()[1]!.querySelector("ul li")!.textContent).toContain("฿0 (nothing to pay)");
    });
  });

  it("reads each edited field as a sentence for screen readers: from, to", () => {
    render(<ChangeHistory changes={[edited]} />);
    const row = items()[0]!;
    expect(within(row).getByText("กายต้องจ่าย จาก ฿5,000 เป็น ฿10,000").classList.contains("sr-only")).toBe(true);
    expect(within(row).getByText("ครบกำหนด จาก 1 มี.ค. เป็น 15 มี.ค.")).toBeTruthy();
    expect(within(row).getByText("หมายเหตุ จาก ว่าง เป็น รวมค่ามัดจำ")).toBeTruthy();
    expect(row.querySelectorAll("del")).toHaveLength(3);
  });

  it("lists what a create set", () => {
    render(<ChangeHistory changes={[manual]} />);
    expect(screen.getByText("จำนวนเงิน ฿5,000")).toBeTruthy();
    expect(screen.getByText("วิธีจ่าย เงินสด")).toBeTruthy();
    expect(screen.getByText("วันที่ได้รับ 15 ม.ค.")).toBeTruthy();
  });

  it("marks a delete in words, keeps what was removed, and shows the reason", () => {
    render(<ChangeHistory changes={[deleted]} />);
    expect(screen.getByText("ลบแล้ว")).toBeTruthy();
    // A past delete is a finished fact, not something to act on: the neutral outline pill, never tomato.
    const pill = screen.getByText("ลบแล้ว").closest("span")!;
    expect(pill.className).not.toContain("tomato");
    expect(pill.className).not.toContain("bg-");
    expect(pill.querySelector("svg")).toBeTruthy();
    expect(screen.getByText("เงินต่อคน ก่อนลบ ฿3,000")).toBeTruthy();
    expect(screen.getByText("เหตุผลจากต้น")).toBeTruthy();
    expect(screen.getByText("“เปิดซ้ำกับรอบที่ 2”")).toBeTruthy();
  });

  it("marks a void (SUC-56 M5) in words, not as a delete, with the amount struck and the reason", () => {
    const voided: ChangeEntry = {
      changeId: "h5",
      at: "2027-01-16T05:00:00Z",
      actor: PRAE,
      action: "void",
      subject: { kind: "collectionPayment", recordId: "p2", member: GUY, collection: C1, via: "manual" },
      fields: [{ field: "amount", before: 500_000 }],
      reason: "กดบันทึกซ้ำ",
    };
    render(<ChangeHistory changes={[voided]} />);
    expect(items()[0]?.querySelector("p")?.textContent).toBe("แพร ยกเลิกการจ่ายของกาย");
    expect(screen.getByText("ยกเลิกแล้ว")).toBeTruthy();
    // A cancelled payment reads as a finished fact: the neutral outline pill, never tomato.
    const pill = screen.getByText("ยกเลิกแล้ว").closest("span")!;
    expect(pill.className).not.toContain("tomato");
    expect(pill.className).not.toContain("bg-");
    expect(pill.querySelector("svg")).toBeTruthy();
    expect(screen.queryByText("ลบแล้ว")).toBeNull();
    expect(screen.getByText("จำนวนเงิน ที่ยกเลิก ฿5,000").classList.contains("sr-only")).toBe(true);
    expect(items()[0]!.querySelectorAll("del")).toHaveLength(1);
    expect(screen.getByText("“กดบันทึกซ้ำ”")).toBeTruthy();
  });

  it("the Trip's details (SUC-79): who changed the name, destination or dates, from what to what, in the title alone", () => {
    render(<ChangeHistory changes={[renamed, destinationChanged, datesChanged]} />);
    expect(items().map((li) => li.querySelector("p")?.textContent)).toEqual([
      "แพร เปลี่ยนชื่อทริปจาก “ญี่ปุ่น” เป็น “เที่ยวโตเกียว”",
      "ต้น (ฉัน) เปลี่ยนที่หมายจาก Tokyo เป็น โอซาก้า",
      "ต้น (ฉัน) เปลี่ยนวันที่ทริปจาก 3–7 เม.ย. เป็น 2 เม.ย.",
    ]);
    // No field lines and no "deleted" pill: the title says it all.
    expect(document.querySelectorAll("del, ins")).toHaveLength(0);
    expect(screen.queryByText("ลบแล้ว")).toBeNull();
  });

  it("shows years on both sides once a date change touches another year", () => {
    const moved = tripDetails("d4", {
      detail: "dates",
      before: { startDate: "2026-12-28", endDate: "2026-12-30" },
      after: { startDate: "2027-12-28", endDate: "2027-12-28" },
    });
    render(<ChangeHistory changes={[moved]} />);
    expect(items()[0]?.querySelector("p")?.textContent).toBe("ต้น (ฉัน) เปลี่ยนวันที่ทริปจาก 28 ธ.ค. 2569 – 30 ธ.ค. 2569 เป็น 28 ธ.ค. 2570");
    cleanup();

    render(
      <StringsProvider locale="en" strings={en}>
        <ChangeHistory changes={[renamed, datesChanged]} recordFilter={{ subject: renamed.subject, clearHref: "/trips/t1/pool-log/history" }} />
      </StringsProvider>,
    );
    expect(items().map((li) => li.querySelector("p")?.textContent)).toEqual([
      "แพร renamed the trip from “ญี่ปุ่น” to “เที่ยวโตเกียว”",
      "ต้น (you) changed the trip dates from 3–7 Apr to 2 Apr",
    ]);
    expect(screen.getByText("Only: Trip details")).toBeTruthy();
  });

  it("one record's history names it and links back to everything", () => {
    render(
      <ChangeHistory
        changes={[manual]}
        recordFilter={{ subject: manual.subject, clearHref: "/trips/t1/pool-log/history" }}
        moreHref="/trips/t1/pool-log/history?record=p2&limit=60"
      />,
    );
    expect(screen.getByText("เฉพาะ: การจ่ายของกาย · เก็บเงินรอบที่ 1")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ดูทั้งหมด" }).getAttribute("href")).toBe("/trips/t1/pool-log/history");
    expect(screen.getByRole("link", { name: "ดูเพิ่ม" })).toBeTruthy();
  });

  it("Pool expenses: who added, edited or deleted which expense, by its title", () => {
    render(<ChangeHistory changes={[expenseEdited, expenseCreated, expenseDeleted]} />);
    expect(items().map((li) => li.querySelector("p")?.textContent)).toEqual([
      "ต้น (ฉัน) แก้ไขรายจ่าย “แท็กซี่ไปชิบูย่า”",
      "กาย เพิ่มรายจ่าย “ราเมนอิจิรัน”",
      "กาย ลบรายจ่าย “ราเมนอิจิรัน”",
    ]);
    // No Collection name on an expense: the second line is the time alone.
    expect(items()[1]?.querySelectorAll("p")[1]?.textContent).toBe("12:40\u00a0น.");
  });

  it("reads a Pool expense's fields: title, category, หารกับ (ทุกคน or names) and the date", () => {
    render(<ChangeHistory changes={[expenseEdited, expenseCreated]} />);
    expect(screen.getByText("รายการ จาก แท็กซี่ เป็น แท็กซี่ไปชิบูย่า")).toBeTruthy();
    expect(screen.getByText("หมวด จาก อื่นๆ เป็น เดินทาง")).toBeTruthy();
    expect(screen.getByText("หารกับ จาก ทุกคน เป็น นุ่น, บอม, กาย")).toBeTruthy();
    expect(screen.getByText("วันที่จ่าย จาก 3 เม.ย. เป็น 4 เม.ย.")).toBeTruthy();
    expect(screen.getByText("หารกับ ทุกคน")).toBeTruthy();
  });

  it("one expense's history names it", () => {
    render(<ChangeHistory changes={[expenseEdited]} recordFilter={{ subject: expenseEdited.subject, clearHref: "/h" }} />);
    expect(screen.getByText("เฉพาะ: รายจ่าย “แท็กซี่ไปชิบูย่า”")).toBeTruthy();
  });

  it("empty: says what will appear", () => {
    render(<ChangeHistory changes={[]} />);
    expect(screen.getByText("ยังไม่มีประวัติการแก้ไข")).toBeTruthy();
  });
});

describe("ChangeHistory: Members, Invite links, rejected Slips and sent marks (SUC-61)", () => {
  const NOON = { memberId: "m3", displayName: "นุ่น" };
  const base = { at: "2027-04-08T03:00:00Z", fields: [] };
  const rows: ChangeEntry[] = [
    { ...base, changeId: "s1", actor: TON, action: "create", subject: { kind: "member", recordId: "m3", member: NOON } },
    { ...base, changeId: "s2", actor: TON, action: "delete", subject: { kind: "member", recordId: "m3", member: NOON } },
    { ...base, changeId: "s3", actor: TON, action: "create", subject: { kind: "inviteLink", recordId: "t1" } },
    { ...base, changeId: "s4", actor: TON, action: "edit", subject: { kind: "inviteLink", recordId: "t1" } },
    { ...base, changeId: "s5", actor: PRAE, action: "edit", subject: { kind: "slip", recordId: "m2", member: GUY } },
    {
      ...base,
      changeId: "s6",
      actor: PRAE,
      action: "create",
      subject: { kind: "settlementTransfer", recordId: "st1", member: GUY },
      fields: [{ field: "amount", after: 1_000_000 }],
    },
  ];
  const titles = () => items().map((li) => li.querySelector("p")?.textContent);

  it("names who did what, in Thai", () => {
    render(<ChangeHistory changes={rows} />);
    expect(titles()).toEqual([
      "ต้น (ฉัน) เพิ่มสมาชิก นุ่น",
      "ต้น (ฉัน) ลบนุ่นออกจากทริป",
      "ต้น (ฉัน) สร้างลิงก์เชิญใหม่",
      "ต้น (ฉัน) ปิดลิงก์เชิญ",
      "แพร กดไม่ผ่านสลิปของกาย",
      "แพร แจ้งว่าโอนให้กาย แล้ว",
    ]);
    // Only the removal carries the delete pill; a sent mark lists its amount.
    expect(screen.getAllByText("ลบแล้ว")).toHaveLength(1);
    expect(within(items()[1]!).getByText("ลบแล้ว")).toBeTruthy();
    expect(within(items()[5]!).getByText("จำนวนเงิน ฿10,000")).toBeTruthy();
  });

  it("names who did what, in English", () => {
    render(
      <StringsProvider locale="en" strings={en}>
        <ChangeHistory changes={rows} />
      </StringsProvider>,
    );
    expect(titles()).toEqual([
      "ต้น (you) added นุ่น",
      "ต้น (you) removed นุ่น from the Trip",
      "ต้น (you) made a new Invite link",
      "ต้น (you) turned off the Invite link",
      "แพร rejected กาย's Slip",
      "แพร marked a transfer to กาย as sent",
    ]);
    expect(screen.getByText("Every add, edit and delete in this Trip: money records, Members, Invite links and Trip details, plus Itinerary items edited or deleted through an AI app. Nobody can edit or delete this list.")).toBeTruthy();
    expect(screen.getAllByText("Deleted")).toHaveLength(1);
    expect(within(items()[5]!).getByText("Amount ฿10,000")).toBeTruthy();
  });

  it("names each one's subject when the history is narrowed to it", () => {
    const only = (subject: ChangeEntry["subject"], locale: "th" | "en") => {
      cleanup();
      const list = <ChangeHistory changes={[]} recordFilter={{ subject, clearHref: "/h" }} />;
      render(locale === "en" ? <StringsProvider locale="en" strings={en}>{list}</StringsProvider> : list);
      return screen.getByText(/^(เฉพาะ|Only):/).textContent;
    };
    expect(rows.map((r) => only(r.subject, "th"))).toEqual([
      "เฉพาะ: นุ่น",
      "เฉพาะ: นุ่น",
      "เฉพาะ: ลิงก์เชิญ",
      "เฉพาะ: ลิงก์เชิญ",
      "เฉพาะ: สลิปของกาย",
      "เฉพาะ: โอนให้กาย",
    ]);
    expect(rows.map((r) => only(r.subject, "en"))).toEqual([
      "Only: นุ่น",
      "Only: นุ่น",
      "Only: Invite link",
      "Only: Invite link",
      "Only: กาย's Slip",
      "Only: Transfer to กาย",
    ]);
  });

  it("a join by the Invite link has no actor in its title: the person who joined is the subject", () => {
    const joined = (member: typeof GUY | typeof TON): ChangeEntry => ({
      ...base,
      changeId: `j-${member.memberId}`,
      actor: member,
      action: "create",
      subject: { kind: "memberJoined", recordId: member.memberId, member },
    });
    render(<ChangeHistory changes={[joined(GUY), joined(TON)]} />);
    expect(titles()).toEqual(["กาย เข้าร่วมทริปด้วยลิงก์เชิญ", "ต้น (ฉัน) เข้าร่วมทริปด้วยลิงก์เชิญ"]);
    expect(screen.queryByText("ลบแล้ว")).toBeNull();
    cleanup();
    render(
      <StringsProvider locale="en" strings={en}>
        <ChangeHistory changes={[joined(GUY), joined(TON)]} recordFilter={{ subject: joined(GUY).subject, clearHref: "/h" }} />
      </StringsProvider>,
    );
    expect(titles()).toEqual(["กาย joined with the Invite link", "ต้น (you) joined with the Invite link"]);
    expect(screen.getByText("Only: กาย")).toBeTruthy();
  });
});

describe("ChangeHistory: a Money holder request cancelled by the lock (SUC-86)", () => {
  const titles = () => items().map((li) => li.querySelector("p")?.textContent);
  it("has no actor in its title: the asked Member is the subject, and there are no fields", () => {
    const entry: ChangeEntry = { at: "2027-04-08T03:00:00Z", fields: [], changeId: "h1", actor: TON, action: "create", subject: { kind: "holderRequest", recordId: GUY.memberId, member: GUY } };
    render(<ChangeHistory changes={[entry]} />);
    expect(titles()).toEqual(["คำขอให้กายเป็นคนถือเงินถูกยกเลิก เพราะมีเงินผ่านกองกลางแล้ว"]);
    cleanup();
    render(
      <StringsProvider locale="en" strings={en}>
        <ChangeHistory changes={[entry]} />
      </StringsProvider>,
    );
    expect(titles()).toEqual(["The request for กาย to be Money holder was cancelled: money has gone through the Pool wallet"]);
  });
});

describe("ChangeHistory: confirming for a Name-only Member, and \"sent\" taken back (SUC-82)", () => {
  const NONG = { memberId: "m9", displayName: "น้อง" };
  const base = { at: "2027-04-08T03:00:00Z", fields: [] as ChangeEntry["fields"], action: "create" as const };
  const onBehalf = { kind: "settlementReceivedOnBehalf", recordId: "st1-0", member: NONG, payer: PRAE, satang: 50_000 } as const;
  const rows: ChangeEntry[] = [
    { ...base, changeId: "b1", actor: TON, subject: { ...onBehalf, sole: false } },
    { ...base, changeId: "b2", actor: PRAE, subject: { ...onBehalf, sole: true } },
    { ...base, changeId: "b3", actor: PRAE, action: "edit", subject: { kind: "settlementTransfer", recordId: "st1-0", member: NONG } },
  ];
  const titles = () => items().map((li) => li.querySelector("p")?.textContent);

  it("says who confirmed for whom, from whom and how much; a solo close; and an undo, with no pill", () => {
    render(<ChangeHistory changes={rows} />);
    expect(titles()).toEqual([
      "ต้น (ฉัน)ยืนยันแทนน้องว่าได้รับเงินจากแพร ฿500",
      "แพรโอนให้น้องแล้ว เคลียร์เอง เพราะไม่มีใครยืนยันแทนได้",
      "แพรยกเลิก “โอนแล้ว” ที่แจ้งน้อง",
    ]);
    expect(screen.queryByText("ลบแล้ว")).toBeNull();
  });

  it("in English", () => {
    render(
      <StringsProvider locale="en" strings={en}>
        <ChangeHistory changes={rows} />
      </StringsProvider>,
    );
    expect(titles()).toEqual([
      "ต้น (you) confirmed for น้อง that แพร's ฿500 arrived",
      "แพร paid น้อง and cleared it, as nobody else could confirm",
      "แพร undid “Sent” to น้อง",
    ]);
  });
});

describe("ChangeHistory: a take-back (SUC-84)", () => {
  const takeBack: ChangeEntry = {
    changeId: "m-t0",
    at: "2027-01-15T07:32:00Z",
    actor: PRAE,
    action: "create",
    subject: { kind: "takeBack", recordId: "m-t0", satang: 25_050 },
    fields: [],
  };

  it("reads who took how much back from the pool, with no field lines", () => {
    render(<ChangeHistory changes={[takeBack]} />);
    const row = within(screen.getByRole("list")).getByRole("listitem");
    expect(row.querySelector("p")?.textContent).toBe("แพร เอาเงินคืนจากกองกลาง ฿250.50");
    expect(row.querySelectorAll("li")).toHaveLength(0);
  });

  it("in English", () => {
    render(
      <StringsProvider locale="en" strings={en}>
        <ChangeHistory changes={[takeBack]} />
      </StringsProvider>,
    );
    expect(within(screen.getByRole("list")).getByRole("listitem").querySelector("p")?.textContent).toBe("แพร took ฿250.50 back from the Pool wallet");
  });
});

describe("ChangeHistory: own-money costs (SUC-84)", () => {
  const cost = (changeId: string, action: ChangeEntry["action"], actor: ChangeEntry["actor"], payer?: ChangeEntry["actor"]): ChangeEntry => ({
    changeId,
    at: "2027-01-15T07:32:00Z",
    actor,
    action,
    subject: { kind: "ownMoneyCost", recordId: "x7", title: "มัดจำที่พัก", satang: 60_000, ...(payer && { payer }) },
    fields: [],
  });
  const rows = [cost("a", "create", PRAE), cost("b", "edit", GUY, PRAE), cost("c", "delete", GUY, PRAE)];
  const titles = () => within(screen.getByRole("list")).getAllByRole("listitem").map((li) => li.querySelector("p")?.textContent);

  it("names the payer only when someone else added, edited or deleted it, so a reader never takes them for the actor", () => {
    render(<ChangeHistory changes={rows} />);
    expect(titles()).toEqual([
      "แพร เพิ่มรายจ่ายที่จ่ายเงินตัวเอง “มัดจำที่พัก”",
      "กาย แก้ไขรายจ่ายที่แพรจ่ายเงินตัวเอง “มัดจำที่พัก”",
      "กาย ลบรายจ่ายที่แพรจ่ายเงินตัวเอง “มัดจำที่พัก”",
    ]);
  });

  it("in English", () => {
    render(
      <StringsProvider locale="en" strings={en}>
        <ChangeHistory changes={rows} />
      </StringsProvider>,
    );
    expect(titles()).toEqual([
      "แพร added the own-money cost “มัดจำที่พัก”",
      "กาย edited แพร's own-money cost “มัดจำที่พัก”",
      "กาย deleted แพร's own-money cost “มัดจำที่พัก”",
    ]);
  });
});
