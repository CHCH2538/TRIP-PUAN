// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StringsProvider } from "@/strings/client";
import { en } from "@/strings/en";
import { ShortfallBanner } from "./shortfall-banner";

afterEach(cleanup);

describe("ShortfallBanner", () => {
  it("says the amount and who covered it, with no button unless it is given a way to top up", () => {
    render(<ShortfallBanner shortfallSatang={150_000} moneyHolderName="แพร" />);
    expect(screen.getByText("เงินกองกลางขาด ฿1,500")).toBeTruthy();
    expect(screen.getByText(/แพร \(คนถือเงิน\) ออกเงินตัวเอง/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("offers เก็บเงินเพิ่ม as a round secondary link when it has the href", () => {
    render(<ShortfallBanner shortfallSatang={150_000} moneyHolderName="แพร" topUpHref="/trips/t1/collections/new?topUp=1" />);
    const link = screen.getByRole("link", { name: "เก็บเงินเพิ่ม" });
    expect(link.getAttribute("href")).toBe("/trips/t1/collections/new?topUp=1");
    expect(link.className).toContain("rounded-full");
  });

  it("speaks English", () => {
    render(
      <StringsProvider locale="en" strings={en}>
        <ShortfallBanner shortfallSatang={150_000} moneyHolderName="Prae" topUpHref="/x" />
      </StringsProvider>,
    );
    expect(screen.getByText("Shortfall of ฿1,500")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Collect more" })).toBeTruthy();
  });
});
