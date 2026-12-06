// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { splitEqually } from "@/domain/split";
import { CancelOnDetail } from "../../side-payments/_components/cancel-on-detail";
import { SideExpenseDetail } from "./side-expense-detail";
import type { SideExpenseDetailData } from "./types";

afterEach(cleanup);

// SUC-85 on the Side expense detail: pills, the two lock lines, and the receiver's cancel.
// Words: Jira SUC-85 comments 12290 and 12383.

const beam = { memberId: "m3", displayName: "บีม", isViewer: true };
const prae = { memberId: "m4", displayName: "แพร" };
const ton = { memberId: "m1", displayName: "ต้น" };
const activities = { categoryId: "activities", name: "กิจกรรม", defaultKey: "activities" as const };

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
    member: memberId === "m3" ? beam : memberId === "m4" ? prae : ton,
    satang,
  })),
};

describe("SideExpenseDetail: Side payments (SUC-85)", () => {
  it("shows no pill and no lock line when no payment was ever chosen", () => {
    render(<SideExpenseDetail sideExpense={detail} backHref="/b" />);
    expect(screen.queryByText("จ่ายแล้ว")).toBeNull();
    expect(screen.queryByText("แจ้งว่าโอนแล้ว")).toBeNull();
    expect(screen.queryByText(/แก้จำนวนเงินหรือคนที่หารไม่ได้/)).toBeNull();
  });

  it("a payment not sent yet locks the bill but has no pill", () => {
    render(<SideExpenseDetail sideExpense={detail} backHref="/b" payments={{ lock: "pending", shares: [{ memberId: "m4", state: "to_pay" }] }} />);
    expect(screen.getByText("รายการนี้อยู่ในการโอนที่รอยืนยัน แก้จำนวนเงินหรือคนที่หารไม่ได้")).toBeTruthy();
    expect(screen.queryByText("แจ้งว่าโอนแล้ว")).toBeNull();
    expect(screen.queryByText("จ่ายแล้ว")).toBeNull();
  });

  it("a sent share says แจ้งว่าโอนแล้ว and a confirmed one จ่ายแล้ว, on their own rows; the confirmed lock line wins", () => {
    render(
      <SideExpenseDetail
        sideExpense={detail}
        backHref="/b"
        payments={{
          lock: "paid",
          shares: [
            { memberId: "m4", state: "confirmed" },
            { memberId: "m1", state: "sent" },
          ],
        }}
      />,
    );
    expect(screen.getByText("จ่ายแล้ว").closest("li")?.textContent).toContain("แพร");
    expect(screen.getByText("แจ้งว่าโอนแล้ว").closest("li")?.textContent).toContain("ต้น");
    expect(screen.getByText("รายการนี้จ่ายกันแล้ว แก้จำนวนเงินหรือคนที่หารไม่ได้")).toBeTruthy();
    expect(screen.queryByText("รายการนี้อยู่ในการโอนที่รอยืนยัน แก้จำนวนเงินหรือคนที่หารไม่ได้")).toBeNull();
  });
});

describe("SideExpenseDetail: a confirmed share (designer, #304)", () => {
  it("says it is paid back, not that it owes, and the other shares still owe", () => {
    render(<SideExpenseDetail sideExpense={detail} backHref="/b" payments={{ lock: "paid", shares: [{ memberId: "m4", state: "confirmed" }] }} />);
    const confirmed = screen.getByText("จ่ายแล้ว").closest("li")!;
    expect(confirmed.textContent).toContain("คืนแล้ว");
    expect(confirmed.textContent).not.toContain("ต้องคืนคุณ");
    // ต้น's share is not paid, so it still reads as owed.
    expect(screen.getAllByText("ต้องคืนคุณ")).toHaveLength(1);
  });
});

describe("CancelOnDetail", () => {
  it("says who chose it, cancels with the payment and step it was shown with, and shows a refusal", async () => {
    const seen: FormData[] = [];
    const action = vi.fn(async (_state: unknown, form: FormData) => {
      seen.push(form);
      return { ok: false as const, error: "sent" as const };
    });
    render(<CancelOnDetail cancels={[{ paymentId: "p1", step: 2, senderName: "แพร" }]} action={action} sideExpenseId="s1" />);
    expect(screen.getByText("แพรเลือกจ่ายรายการนี้แล้วแต่ยังไม่ได้โอน ยกเลิกได้ถ้าจะแก้รายการ")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ยกเลิกการโอนของแพร" }));
    await waitFor(() => expect(seen).toHaveLength(1));
    // Started here, so it lands back here: the fixed word and this Side expense's ID, nothing else.
    expect([...seen[0]!.keys()].sort()).toEqual(["origin", "paymentId", "sideExpenseId", "step"]);
    expect([seen[0]!.get("paymentId"), seen[0]!.get("step"), seen[0]!.get("origin"), seen[0]!.get("sideExpenseId")]).toEqual(["p1", "2", "side-expense", "s1"]);
    expect(await screen.findByText(/แพรแจ้งว่าโอนแล้ว ยกเลิกไม่ได้/)).toBeTruthy();
  });
});
