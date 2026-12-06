// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { getStrings } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { SidePaymentsAwaiting, SidePaymentsOweRow } from "./home-sections";

afterEach(cleanup);

// SUC-85 on the Trip home. Words: Jira SUC-85 comments 12290 and 12383.

describe("SidePaymentsOweRow", () => {
  it("is one link into the choose screen, with the number of bills and the total", () => {
    render(<SidePaymentsOweRow count={3} satang={21_500} href="/trips/t1/side-payments" />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/trips/t1/side-payments");
    expect(link.textContent).toContain("จ่ายแยกที่ฉันต้องคืน");
    expect(link.textContent).toContain("3 รายการ · ฿215");
  });
});

describe("SidePaymentsAwaiting", () => {
  const row = { paymentId: "p1", href: "/trips/t1/side-payments/p1", senderName: "กาย", itemCount: 2, satang: 6_500 };

  it("names the sender, the bills and the amount, and links to the payment", () => {
    render(<SidePaymentsAwaiting mine={[row]} onBehalf={[]} />);
    expect(screen.getByText("รอคุณยืนยัน")).toBeTruthy();
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/trips/t1/side-payments/p1");
    expect(link.textContent).toContain("กายแจ้งว่าโอนให้คุณแล้ว");
    expect(link.textContent).toContain("จ่ายแยก 2 รายการ");
    expect(link.textContent).toContain("฿65");
  });

  it("puts what the viewer confirms for a Name-only receiver in its own section, by the Settlement's words", () => {
    render(<SidePaymentsAwaiting mine={[]} onBehalf={[{ ...row, receiverName: "น้อง" }]} />);
    expect(screen.queryByText("รอคุณยืนยัน")).toBeNull();
    expect(screen.getByText("รอคุณยืนยันแทน")).toBeTruthy();
    expect(screen.getByRole("link").textContent).toContain("กาย → น้อง");
  });

  it("English: the two sections have different headings (designer, #304)", () => {
    render(
      <StringsProvider locale="en" strings={getStrings("en")}>
        <SidePaymentsAwaiting mine={[row]} onBehalf={[{ ...row, receiverName: "Nong" }]} />
      </StringsProvider>,
    );
    expect(screen.getByText("Waiting for you to confirm")).toBeTruthy();
    expect(screen.getByText("Waiting for you to confirm for others")).toBeTruthy();
  });

  it("shows nothing when nothing waits", () => {
    const { container } = render(<SidePaymentsAwaiting mine={[]} onBehalf={[]} />);
    expect(container.textContent).toBe("");
  });
});
