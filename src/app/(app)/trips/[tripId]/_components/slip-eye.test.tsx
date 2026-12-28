// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StringsProvider } from "@/strings/client";
import { en } from "@/strings/en";
import { SlipEye } from "./slip-eye";

afterEach(cleanup);

const src = (id: string) => `/api/trips/t1/slips/${id}/image`;

describe("SlipEye (SUC-117)", () => {
  it("is a button that says whose Slip it opens, and asks for no picture until it is pressed", async () => {
    const { container } = render(<SlipEye srcs={[src("s1")]} name="นุ่น" />);
    expect(container.querySelector("img")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "ดูสลิปของนุ่น" }));
    const dialog = await screen.findByRole("dialog", { name: "รูปสลิป" });
    expect(within(dialog).getByRole("img", { name: "สลิปของนุ่น" }).getAttribute("src")).toBe(src("s1"));
    // One Slip: nothing to step through.
    expect(within(dialog).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "ปิดรูปสลิป" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Focus goes back to the eye.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "ดูสลิปของนุ่น" }));
  });

  it("paid in parts: opens on the newest and steps to the older ones, and opens on the newest again", async () => {
    render(<SlipEye srcs={[src("new"), src("old")]} name="กาย" />);
    const eye = screen.getByRole("button", { name: "ดูสลิปของกาย" });
    fireEvent.click(eye);
    const dialog = await screen.findByRole("dialog");
    const shown = () => screen.getByRole("dialog").querySelector("img")!.getAttribute("src");
    const newer = within(dialog).getByRole<HTMLButtonElement>("button", { name: "สลิปที่ใหม่กว่า" });
    const older = within(dialog).getByRole<HTMLButtonElement>("button", { name: "สลิปที่เก่ากว่า" });
    expect(shown()).toBe(src("new"));
    expect(within(dialog).getByRole("status").textContent).toBe("สลิป 1 จาก 2");
    expect(newer.disabled).toBe(true);
    fireEvent.click(older);
    expect(shown()).toBe(src("old"));
    expect(within(dialog).getByRole("status").textContent).toBe("สลิป 2 จาก 2");
    expect(older.disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "ปิดรูปสลิป" }));
    fireEvent.click(eye);
    await screen.findByRole("dialog");
    expect(shown()).toBe(src("new"));
  });

  it("speaks English on an English session", () => {
    render(
      <StringsProvider locale="en" strings={en}>
        <SlipEye srcs={[src("s1")]} name="Noon" />
      </StringsProvider>,
    );
    expect(screen.getByRole("button", { name: "View Noon's Slip" })).toBeTruthy();
  });

  it("draws nothing for an address it doesn't trust", () => {
    const { container } = render(<SlipEye srcs={["https://evil.example/s1", "//evil.example/s1", "javascript:alert(1)"]} name="กาย" />);
    expect(container.innerHTML).toBe("");
  });
});
