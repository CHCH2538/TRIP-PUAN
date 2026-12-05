// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { formatThaiDate } from "@/domain/thai-date";
import { resetCelebrateOnce } from "./celebrate-once";
import { SlipStatus, type SlipStatusProps } from "./slip-status";

beforeAll(() => {
  // Celebration asks for reduced motion; jsdom has no matchMedia. Reduced: no confetti to draw.
  window.matchMedia ??= ((query: string) => ({ matches: true, media: query })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);
beforeEach(() => {
  window.localStorage.clear();
  resetCelebrateOnce();
});

const context: Omit<SlipStatusProps, "slip" | "newSlipHref"> = {
  collectionNumber: 1,
  satang: 1_000_000,
  holder: { displayName: "แพร" },
  today: "2027-01-15",
  tripHref: "/trips/t1",
  payHref: "/trips/t1/collections/c1/pay",
};
const NEW = "/trips/t1/collections/c1/slip?new=1";

describe("SlipStatus waiting (S10 sent)", () => {
  it("says who has the Slip, that it is waiting, and when it was sent", () => {
    render(<SlipStatus {...context} newSlipHref={NEW} slip={{ status: "waiting", sentAt: "2027-01-15T07:32:00Z", isUnchecked: false }} />);
    expect(screen.getByRole("heading", { level: 2, name: "ส่งสลิปให้แพรแล้ว" })).toBeTruthy();
    expect(screen.getByText("รอตรวจสลิป")).toBeTruthy();
    expect(screen.getByText("14:32 น.")).toBeTruthy();
    expect(screen.getByText("เก็บเงินรอบที่ 1")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("link", { name: "กลับหน้าทริป" }).getAttribute("href")).toBe("/trips/t1");
  });

  it("flags an unchecked Slip and shows the image from the private route", () => {
    render(
      <SlipStatus
        {...context}
        collectionName="ค่ามัดจำที่พัก"
        newSlipHref={NEW}
        slip={{ status: "waiting", sentAt: "2027-01-03T07:32:00Z", isUnchecked: true, imageSrc: "/api/trips/t1/slips/s1/image" }}
      />,
    );
    expect(screen.getByText(/อ่าน QR ในสลิปไม่ได้/)).toBeTruthy();
    // A note carries a left rule, not a boxed outline that reads like a field or a card (SUC-74).
    expect(screen.getByText(/อ่าน QR ในสลิปไม่ได้/).className).toContain("border-l-4");
    expect(screen.getByText(/อ่าน QR ในสลิปไม่ได้/).className).not.toMatch(/border-2|border-dashed/);
    expect(screen.getByRole("img", { name: "สลิปที่ส่ง ค่ามัดจำที่พัก" }).getAttribute("src")).toBe("/api/trips/t1/slips/s1/image");
    expect(screen.getByText(`${formatThaiDate("2027-01-03")} 14:32 น.`)).toBeTruthy();
    expect(screen.getByText("ค่ามัดจำที่พัก")).toBeTruthy();
  });
});

describe("SlipStatus confirmed (S10 verified)", () => {
  const confirmed = { status: "confirmed", slipId: "s1", confirmedAt: "2027-01-15T07:32:00Z", satang: 1_000_000, remainingSatang: 0 } as const;

  it("plays the celebration once per phone, then shows the end frame", () => {
    const { container, unmount } = render(<SlipStatus {...context} newSlipHref={NEW} slip={confirmed} />);
    expect(screen.getByRole("heading", { level: 2, name: "แพรยืนยันแล้ว" })).toBeTruthy();
    expect(container.querySelector(".tp-play")).not.toBeNull();
    expect(container.querySelector("canvas")).not.toBeNull();
    expect(window.localStorage.getItem("tp:slip-celebrated:s1")).toBe("1");
    unmount();

    resetCelebrateOnce(); // a new page load
    const again = render(<SlipStatus {...context} newSlipHref={NEW} slip={confirmed} />);
    expect(again.container.querySelector(".tp-play")).toBeNull();
    expect(again.container.querySelector("canvas")).toBeNull();
    expect(again.container.querySelector(".tp-stamp")?.textContent).toBe("จ่ายแล้ว");
  });

  it("shows the amount, the Money holder and paid, with one way back", () => {
    render(<SlipStatus {...context} newSlipHref={NEW} slip={confirmed} />);
    expect(screen.getByText("฿10,000")).toBeTruthy();
    expect(screen.getByText("แพร (คนถือเงิน)")).toBeTruthy();
    expect(screen.getAllByText("จ่ายแล้ว").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["กลับหน้าทริป"]);
  });

  it("a part confirmation does not celebrate and offers to pay the rest", () => {
    const { container } = render(
      <SlipStatus {...context} newSlipHref={NEW} slip={{ ...confirmed, satang: 600_000, remainingSatang: 400_000 }} />,
    );
    expect(container.querySelector(".tp-stamp")).toBeNull();
    expect(screen.getByText("จ่ายบางส่วน · เหลือ ฿4,000")).toBeTruthy();
    expect(screen.getByRole("link", { name: "จ่ายส่วนที่เหลือ" }).getAttribute("href")).toBe(context.payHref);
    expect(window.localStorage.getItem("tp:slip-celebrated:s1")).toBeNull();
  });
});

describe("SlipStatus rejected (S10 rejected)", () => {
  it("shows the reason in the Money holder's words and links to a new Slip", () => {
    render(
      <SlipStatus
        {...context}
        newSlipHref={NEW}
        slip={{ status: "rejected", rejectedAt: "2027-01-15T08:00:00Z", reason: "ชื่อบัญชีคนรับไม่ใช่แพร" }}
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "สลิปไม่ผ่าน" })).toBeTruthy();
    expect(screen.getByText("แพรตรวจแล้ว ยังไม่นับว่าจ่ายรอบนี้")).toBeTruthy();
    expect(screen.getByText("“ชื่อบัญชีคนรับไม่ใช่แพร”")).toBeTruthy();
    expect(screen.getByText("ตรวจเมื่อ 15:00 น.")).toBeTruthy();
    expect(screen.getByText("ถ้าโอนไปแล้วจริง ให้แพรเช็กแอปธนาคาร แล้วบันทึกจำนวนที่ได้รับให้เองในแอป ไม่ต้องส่งสลิปเดิมซ้ำ")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ส่งสลิปใหม่" }).getAttribute("href")).toBe(NEW);
  });
});

describe("SlipStatus rejected by an earlier Money holder", () => {
  it("names who rejected it, without calling them the Money holder", () => {
    render(
      <SlipStatus
        {...context}
        newSlipHref={NEW}
        slip={{ status: "rejected", rejectedAt: "2027-01-15T08:00:00Z", reason: "ยอดไม่ตรง", byName: "ต้น" }}
      />,
    );
    expect(screen.getByText("ต้นตรวจแล้ว ยังไม่นับว่าจ่ายรอบนี้")).toBeTruthy();
    expect(screen.getByText("เหตุผลจากต้น")).toBeTruthy();
  });
});

describe("SlipStatus image source", () => {
  it("drops the Slip row when imageSrc is not a blob: URL or same-origin path", () => {
    render(
      <SlipStatus
        {...context}
        newSlipHref={NEW}
        slip={{ status: "waiting", sentAt: "2027-01-15T07:32:00Z", isUnchecked: false, imageSrc: "https://evil.example/x.png" }}
      />,
    );
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText("สลิป")).toBeNull();
  });
});
