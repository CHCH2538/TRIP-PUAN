// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StringsProvider } from "@/strings/client";
import { en } from "@/strings/en";
import type { ChangeEntry } from "../../_components/types";
import { ChangeHistory } from "./change-history";

afterEach(cleanup);

// SUC-85: a Side payment's lines in the Change history (Jira SUC-85 comments 12290 and 12383).

const PRAE = { memberId: "m6", displayName: "แพร" };
const TON = { memberId: "m1", displayName: "ต้น", isViewer: true };
const GUY = { memberId: "m2", displayName: "กาย" };
const NONG = { memberId: "m9", displayName: "น้อง" };
const base = { at: "2027-04-08T03:00:00Z", fields: [] as ChangeEntry["fields"] };
const pay = (event: "created" | "sent" | "sentUndone" | "notReceived" | "confirmed" | "cancelled", extra: object = {}) =>
  ({ kind: "sidePayment", recordId: "sp1", event, sender: GUY, receiver: PRAE, satang: 5_000, count: 2, onBehalf: false, sole: false, ...extra }) as const;
const titles = () =>
  screen
    .getAllByRole("listitem")
    .filter((li) => li.querySelector("p"))
    .map((li) => li.querySelector("p")?.textContent);

describe("ChangeHistory: Side payments (SUC-85)", () => {
  it("sender and receiver forms name the other Member once, with the amount and the bills", () => {
    const rows: ChangeEntry[] = [
      { ...base, changeId: "s1", actor: GUY, action: "create", subject: pay("created") },
      { ...base, changeId: "s2", actor: GUY, action: "create", subject: pay("sent") },
      { ...base, changeId: "s3", actor: GUY, action: "edit", subject: pay("sentUndone") },
      { ...base, changeId: "s4", actor: PRAE, action: "edit", subject: pay("notReceived") },
      { ...base, changeId: "s5", actor: PRAE, action: "create", subject: pay("confirmed") },
      { ...base, changeId: "s6", actor: GUY, action: "edit", subject: pay("cancelled") },
      { ...base, changeId: "s7", actor: PRAE, action: "edit", subject: pay("cancelled") },
    ];
    render(<ChangeHistory changes={rows} />);
    expect(titles()).toEqual([
      "กาย เลือกโอนจ่ายแยกให้แพร ฿50 · 2 รายการ",
      "กาย แจ้งว่าโอนจ่ายแยกให้แพร ฿50 · 2 รายการ",
      "กาย ยกเลิก “โอนแล้ว” ให้แพร ฿50",
      "แพร แจ้งว่าเงินจากกายยังไม่เข้า ฿50",
      "แพร ยืนยันว่าได้รับจากกาย ฿50",
      "กาย ยกเลิกการโอนจ่ายแยกให้แพร ฿50 · 2 รายการ",
      "แพร ยกเลิกการโอนจ่ายแยกจากกาย ฿50 · 2 รายการ",
    ]);
  });

  it("someone acting for a Name-only receiver is named as acting for them", () => {
    const behalf = { receiver: NONG };
    const rows: ChangeEntry[] = [
      { ...base, changeId: "o1", actor: TON, action: "edit", subject: pay("notReceived", behalf) },
      { ...base, changeId: "o2", actor: TON, action: "edit", subject: pay("cancelled", behalf) },
      { ...base, changeId: "o3", actor: TON, action: "create", subject: pay("confirmed", { ...behalf, onBehalf: true }) },
      { ...base, changeId: "o4", actor: GUY, action: "create", subject: pay("confirmed", { ...behalf, onBehalf: true, sole: true }) },
    ];
    render(<ChangeHistory changes={rows} />);
    expect(titles()).toEqual([
      "ต้น (ฉัน) แจ้งแทนน้องว่าเงินจากกายยังไม่เข้า ฿50",
      "ต้น (ฉัน) ยกเลิกแทนน้อง การโอนจ่ายแยกจากกาย ฿50 · 2 รายการ",
      "ต้น (ฉัน)ยืนยันแทนน้องว่าได้รับเงินจากกาย ฿50",
      "กายโอนให้น้องแล้ว เคลียร์เอง เพราะไม่มีใครยืนยันแทนได้",
    ]);
  });

  it("the Settlement cancelling unconfirmed ones is one line with the count", () => {
    const row: ChangeEntry = { ...base, changeId: "c1", actor: TON, action: "edit", subject: { kind: "sidePaymentsCancelled", recordId: "t1", count: 3 } };
    render(<ChangeHistory changes={[row]} />);
    expect(titles()).toEqual(["การโอนจ่ายแยกที่ยังไม่ยืนยัน 3 ครั้งถูกยกเลิก เพราะเริ่มเคลียร์เงินแล้ว รวมอยู่ในเคลียร์เงินแล้ว"]);
  });

  it("English: the lines 12383 and the designer gave, with the bills counted", () => {
    const rows: ChangeEntry[] = [
      { ...base, changeId: "e1", actor: GUY, action: "create", subject: pay("created", { count: 1 }) },
      { ...base, changeId: "e2", actor: PRAE, action: "edit", subject: pay("notReceived") },
      { ...base, changeId: "e3", actor: GUY, action: "edit", subject: pay("sentUndone") },
      { ...base, changeId: "e4", actor: PRAE, action: "create", subject: pay("confirmed") },
      { ...base, changeId: "e5", actor: TON, action: "edit", subject: { kind: "sidePaymentsCancelled", recordId: "t1", count: 1 } },
      { ...base, changeId: "e6", actor: TON, action: "edit", subject: { kind: "sidePaymentsCancelled", recordId: "t1", count: 3 } },
    ];
    render(
      <StringsProvider locale="en" strings={en}>
        <ChangeHistory changes={rows} />
      </StringsProvider>,
    );
    expect(titles()).toEqual([
      "กาย made a Side payment to แพร: ฿50 · 1 bill",
      "แพร said the money from กาย hasn't come in: ฿50",
      "กาย undid “Sent” on the Side payment to แพร: ฿50",
      "แพร confirmed the Side payment from กาย came in: ฿50",
      "1 unconfirmed Side payment was cancelled because the Settlement started. They're already in the Settlement.",
      "3 unconfirmed Side payments were cancelled because the Settlement started. They're already in the Settlement.",
    ]);
  });
});
