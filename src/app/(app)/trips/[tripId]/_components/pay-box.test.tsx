// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SettlementParty, SettlementTransfer } from "../settlement/_components/types";
import { collection } from "./home-fixtures";
import { PayBox } from "./pay-box";
import { payItems, type PayItemsInput } from "./pay-items";
import type { HomePhase } from "./types";

// Match Thai text as written: the catalogue's joiners are not part of what these tests pin.
vi.mock("@/strings/keep-together", async (original) => ({
  ...(await original<typeof import("@/strings/keep-together")>()),
  keepCatalogueTogether: <T,>(catalogue: T) => catalogue,
}));

afterEach(cleanup);

const me: SettlementParty = { kind: "member", memberId: "m2", displayName: "นุ่น", isMe: true };
const person = (id: string, displayName: string): SettlementParty => ({ kind: "member", memberId: id, displayName, isMe: false });
const transfer = (id: string, to: SettlementParty, satang: number, status: SettlementTransfer["status"] = "todo"): SettlementTransfer => ({
  transferId: id,
  from: me,
  to,
  satang,
  status,
  receiverHasPromptPay: true,
  href: `/trips/t1/settlement?transfer=${id}`,
});
const bill = (satang: number) => ({ satang, paymentId: null });
const side = (memberId: string, displayName: string, bills: number[]) => ({ payee: { memberId, displayName }, bills: bills.map(bill) });

function renderBox(input: Partial<PayItemsInput> = {}, extra: { phase?: HomePhase; waitForCollection?: boolean } = {}) {
  const phase = extra.phase ?? input.phase ?? "pre-trip";
  const items = payItems({ tripId: "t1", phase, collections: [], sidePayments: null, transfers: [], ...input });
  return render(<PayBox items={items} phase={phase} tripId="t1" moneyHolderName="แพร" waitForCollection={extra.waitForCollection} />);
}
const box = () => screen.getByRole("region", { name: /ที่ต้อง/ });
const button = (name: RegExp | string) => screen.queryByRole("link", { name });

describe("PayBox", () => {
  it("one Collection: a straight box ruled 2px ink top and bottom, its content clear of the white edge, the title, the total, the row and one primary to that Collection's pay screen", () => {
    renderBox({ collections: [collection(1)] });
    expect(box().className).toContain("border-y-2");
    // SUC-114: text and amounts touched the edge of the white box, so it has side padding and still no side rules.
    expect(box().className).toContain("px-4");
    expect(box().className).not.toMatch(/border-x/);
    expect(box().className).toContain("border-ink");
    expect(within(box()).getByRole("heading", { level: 2, name: "ที่ต้องจ่าย" })).toBeTruthy();
    expect(box().textContent).toContain("฿10,000");
    const row = screen.getByRole("link", { name: /เก็บเงินรอบที่\s*1/ });
    expect(row.textContent).toContain("ให้แพร (คนถือเงิน) · ภายใน 15\u00a0ม.ค.");
    const pay = button("จ่าย ฿10,000")!;
    expect(pay.getAttribute("href")).toBe("/trips/t1/collections/c1/pay");
    expect(pay.className).toContain("shadow-offset");
  });

  it("a partial payment shows what is left, in the row and in the button", () => {
    renderBox({ collections: [collection(1, { status: "partial", paidSatang: 400_000, remainingSatang: 600_000 })] });
    expect(box().textContent).toContain("฿6,000");
    expect(button("จ่าย ฿6,000")).toBeTruthy();
  });

  it("a rejected Slip keeps its pill and the action becomes sending a new Slip", () => {
    renderBox({ collections: [collection(1, { rejection: { byName: "แพร", reason: "ยอดไม่ตรง" } })] });
    expect(within(box()).getByText("สลิปไม่ผ่าน")).toBeTruthy();
    expect(button("ส่งสลิปใหม่")!.getAttribute("href")).toBe("/trips/t1/collections/c1/slip");
    expect(button(/^จ่าย ฿/)).toBeNull();
  });

  it("one Side payment: its row, and the primary opens the choose screen", () => {
    renderBox({ sidePayments: { canPay: true, groups: [side("m3", "บอม", [30_000, 20_000])] } });
    expect(within(box()).getByText("จ่ายแยกคืนบอม")).toBeTruthy();
    expect(within(box()).getByText("2 รายการ · จ่ายตรงให้บอม")).toBeTruthy();
    expect(button("จ่าย ฿500")!.getAttribute("href")).toBe("/trips/t1/side-payments?payee=m3");
  });

  it("two or more rows: the total of both, and the primary opens the pay screen", () => {
    renderBox({ collections: [collection(1)], sidePayments: { canPay: true, groups: [side("m3", "บอม", [30_000])] } });
    expect(box().textContent).toContain("฿10,300");
    expect(button("จ่าย ฿10,300")!.getAttribute("href")).toBe("/trips/t1/pay");
    expect(within(box()).getAllByRole("listitem").length).toBe(2);
  });

  it("a waiting Slip: the pill, left out of the total, no button", () => {
    renderBox({ collections: [collection(1, { status: "waiting", slipSentOn: "2027-01-02" })] });
    expect(within(box()).getByText("รอคนถือเงินตรวจ")).toBeTruthy();
    expect(box().textContent).not.toContain("฿10,000");
    expect(button(/^จ่าย/)).toBeNull();
  });

  it("a waiting Slip beside a Side payment: only the Side payment is in the total", () => {
    renderBox({ collections: [collection(1, { status: "waiting" })], sidePayments: { canPay: true, groups: [side("m3", "บอม", [30_000])] } });
    expect(button("จ่าย ฿300")!.getAttribute("href")).toBe("/trips/t1/side-payments?payee=m3");
  });

  it("later Collections: a muted line with their sum, linking to the pay screen", () => {
    renderBox({ collections: [collection(1), collection(2, { owedSatang: 500_000, remainingSatang: 500_000 })] });
    const line = screen.getByRole("link", { name: "รอบถัดไป อีก ฿5,000 · จ่ายล่วงหน้าได้ในหน้าจ่าย" });
    expect(line.getAttribute("href")).toBe("/trips/t1/pay");
    // The later Collection is not a row, and not in the total.
    expect(button("จ่าย ฿10,000")).toBeTruthy();
  });

  it("nothing to pay: the box stays, with a sun disc, a check and no button", () => {
    renderBox({ collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 })] });
    expect(within(box()).getByText("ไม่มีอะไรต้องจ่ายตอนนี้")).toBeTruthy();
    expect(within(box()).getByText("จ่ายครบทุกรอบแล้ว")).toBeTruthy();
    const disc = box().querySelector(".rounded-full.bg-sun");
    expect(disc?.querySelector("svg")).toBeTruthy();
    expect(within(box()).queryByRole("link")).toBeNull();
  });

  it("nothing to pay but a later Collection to pay early: the empty state and the pay-early line", () => {
    renderBox({ collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }), collection(2, { owedSatang: 500_000, remainingSatang: 500_000 })] });
    expect(within(box()).getByText("ไม่มีอะไรต้องจ่ายตอนนี้")).toBeTruthy();
    expect(button(/^รอบถัดไป อีก ฿5,000/)).toBeTruthy();
    expect(button(/^จ่าย ฿/)).toBeNull();
  });

  it("a Left member: the rows with the pay note, no button, no links and no pay-early line", () => {
    renderBox({ viewOnly: true, collections: [collection(1), collection(2, { owedSatang: 500_000, remainingSatang: 500_000 })] });
    expect(within(box()).getByText("จ่ายให้แพรโดยตรง แล้วแพรจะบันทึกให้")).toBeTruthy();
    expect(within(box()).queryAllByRole("link")).toEqual([]);
  });

  it("the Money holder is being changed: the Banner stands where the Collection row would be; Side payments stay", () => {
    renderBox({ holderChanging: true, collections: [collection(1)], sidePayments: { canPay: true, groups: [side("m3", "บอม", [30_000])] } });
    expect(within(box()).getByRole("status").textContent).toContain("กำลังเปลี่ยนคนถือเงิน");
    expect(within(box()).queryByText(/เก็บเงินรอบที่/)).toBeNull();
    expect(within(box()).getByText("จ่ายแยกคืนบอม")).toBeTruthy();
    expect(button("จ่าย ฿300")!.getAttribute("href")).toBe("/trips/t1/side-payments?payee=m3");
  });

  it("no Collection yet, for anyone who cannot start one: the wait line inside the box, no button", () => {
    renderBox({}, { waitForCollection: true });
    expect(within(box()).getByText(/รอคนสร้างทริปหรือคนถือเงินเริ่มเก็บเงิน/)).toBeTruthy();
    expect(within(box()).queryByText("ไม่มีอะไรต้องจ่ายตอนนี้")).toBeNull();
    expect(within(box()).queryByRole("link")).toBeNull();
  });

  describe("Settling", () => {
    const settling = (transfers: SettlementTransfer[], rest: Partial<PayItemsInput> = {}) => renderBox({ phase: "settling", transfers, ...rest });

    it("one transfer: ที่ต้องโอน, the receiver's name, who confirms, and a primary to that transfer", () => {
      settling([transfer("x1", person("m5", "ต้น"), 77_000)]);
      expect(within(box()).getByRole("heading", { level: 2, name: "ที่ต้องโอน" })).toBeTruthy();
      expect(within(box()).getByText("ต้น")).toBeTruthy();
      expect(within(box()).getByText("ต้นเป็นคนกดยืนยัน")).toBeTruthy();
      const go = button("โอน ฿770")!;
      expect(go.getAttribute("href")).toBe("/trips/t1/settlement?transfer=x1");
    });

    it("two transfers: the primary opens the pay screen", () => {
      settling([transfer("x1", person("m5", "ต้น"), 77_000), transfer("x2", person("m6", "กาย"), 23_000)]);
      expect(button("โอน ฿1,000")!.getAttribute("href")).toBe("/trips/t1/pay");
    });

    it("a sent transfer keeps its waiting line and is left out of the total", () => {
      settling([transfer("x1", person("m5", "ต้น"), 77_000), transfer("x2", person("m6", "กาย"), 23_000, "sent")]);
      expect(within(box()).getByText(/กายยังไม่ได้ยืนยัน|รอ/)).toBeTruthy();
      expect(button("โอน ฿770")!.getAttribute("href")).toBe("/trips/t1/settlement?transfer=x1");
    });

    it("nothing to transfer: the empty state, no button, no later-Collections line", () => {
      settling([]);
      expect(within(box()).getByText("ไม่มีอะไรต้องจ่ายตอนนี้")).toBeTruthy();
      expect(within(box()).queryByRole("link")).toBeNull();
    });
  });
});
