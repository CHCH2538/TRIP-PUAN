// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import { format, getStrings } from "@/strings";
import { ClaudeConsent, type ClaudeConsentProps } from "./claude-consent";
import { ClaudeConsentError } from "./claude-consent-error";

beforeAll(() => {
  // The Radix tick box measures itself; jsdom has no ResizeObserver.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);

const t = getStrings().claudeConnection.consent;
const noop = vi.fn(async (): Promise<ActionResult> => ({ ok: true, data: undefined }));
const ALL_BOXES = ["itinerary", "money", "members"] as const;
const boxesSent = () => new FormData(screen.getByRole("button", { name: t.allow }).closest("form")!).getAll("box");

const renderIt = (props: Partial<ClaudeConsentProps> = {}) =>
  render(
    <ClaudeConsent
      client={{ name: "Claude", host: "claude.ai" }}
      signedInAs="นุ่น"
      loopback={false}
      returnsToHost="claude.ai"
      asks={[]}
      allowAction={noop}
      denyAction={noop}
      {...props}
    />,
  );

describe("ClaudeConsent (SUC-29)", () => {
  it("names the app with its host, who is signed in, what it sees and never sees, and the PDPA line", () => {
    renderIt();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(format(t.title, { name: "Claude" }));
    expect(screen.getByText("จาก claude.ai")).toBeTruthy();
    expect(screen.getByText("เข้าสู่ระบบอยู่ในชื่อ นุ่น")).toBeTruthy();
    for (const line of Object.values(t.read)) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByText(t.hidden)).toBeTruthy();
    for (const line of Object.values(t.cannot)) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByText(format(t.privacy, { name: "Claude" }))).toBeTruthy();
    expect(screen.getByText("ทำผ่าน Claude ไม่ได้")).toBeTruthy();
    expect(screen.getByText("เสร็จแล้วจะกลับไปที่ claude.ai")).toBeTruthy();
    expect(screen.getByRole("link", { name: t.manage }).getAttribute("href")).toBe("/account/claude");
  });

  it("lists the 9 things it can see, in the designer's order, and what it never sees (SUC-89, comment 12324)", () => {
    renderIt();
    const list = screen.getByText("ทริปที่คุณอยู่").closest("ul")!;
    expect([...list.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "ทริปที่คุณอยู่",
      "สมาชิก",
      "รอบเก็บเงิน",
      "สลิปที่รอตรวจ",
      "ยอดของแต่ละคน",
      "บันทึกกองกลาง",
      "ประวัติการแก้ไข",
      "จ่ายแยก",
      "เคลียร์เงิน",
    ]);
    expect(screen.getByText("เลขบัญชีและพร้อมเพย์แบบเต็ม รูปสลิป และลิงก์เชิญ")).toBeTruthy();
  });

  it("names ChatGPT the same way: our name for it, its host, and no word about Claude (SUC-90)", () => {
    const { container } = renderIt({ client: { name: "ChatGPT", host: "chatgpt.com" }, returnsToHost: "chatgpt.com", asks: ALL_BOXES });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("ให้ ChatGPT เข้า\u2060ถึงทริปของคุณไหม");
    expect(screen.getByText("จาก chatgpt.com")).toBeTruthy();
    expect(screen.getByText(format(t.privacy, { name: "ChatGPT" }))).toBeTruthy();
    expect(container.textContent).toContain(format(t.write.boxes.money.sub, { name: "ChatGPT" }));
    expect(container.textContent).toContain(format(t.write.moneyAlso, { name: "ChatGPT" }));
    expect(container.textContent).toContain(format(t.write.boxes.members.sub, { name: "ChatGPT" }));
    expect(container.textContent).not.toContain("Claude");
    expect(container.textContent).not.toContain("{name}");
  });

  it("offers no write box unless one is asked for, and then says the app can't change anything", () => {
    const { container } = renderIt();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText(t.write.title)).toBeNull();
    expect(container.textContent).not.toContain(t.write.boxes.money.label);
    expect(screen.getByText(t.cannotReadOnly)).toBeTruthy();
    expect(boxesSent()).toEqual([]);
    cleanup();
    renderIt({ asks: ALL_BOXES });
    expect(screen.queryByText(t.cannotReadOnly)).toBeNull();
    expect(screen.getByText("ลบรอบเก็บเงินหรือรายจ่าย และแก้รอบเก็บเงินหรือรายจ่ายที่คุณไม่ได้เพิ่มผ่านแอป AI นี้")).toBeTruthy();
  });

  it("offers the three write boxes in order, all unticked, in the designer's words (SUC-89, comment 12303)", () => {
    renderIt({ asks: ALL_BOXES });
    expect(screen.getByRole("heading", { level: 3, name: "ให้ทำแทนคุณได้ด้วย" })).toBeTruthy();
    expect(screen.getByText("เลือกได้")).toBeTruthy();
    expect(screen.getByText("ไม่ติ๊กเลย Claude จะดูได้อย่างเดียว")).toBeTruthy();
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.map((box) => box.getAttribute("aria-checked"))).toEqual(["false", "false", "false"]);
    expect(boxes.map((box) => box.textContent)).toEqual([
      "เขียนกำหนดการ" + "ดู เพิ่ม แก้ และลบรายการในกำหนดการของทริป",
      "บันทึกเงิน" +
        "เพิ่มรอบเก็บเงิน รายจ่ายกองกลาง จ่ายแยก และสำรองจ่าย รวมถึงรายจ่ายที่คนถือเงินออกเอง ซึ่งนับทันทีโดยไม่ต้องอนุมัติ แก้ได้เฉพาะรายการที่ Claude เพิ่มเอง ลบไม่ได้" +
        "ติ๊กข้อนี้ Claude ยังทำ 3 อย่างนี้แทนคุณได้ด้วย" +
        "• ยืนยันหรือตีกลับสลิป" +
        "• เริ่มเคลียร์เงิน" +
        "• บอกว่าโอนแล้ว",
      "จัดการสมาชิกและลิงก์เชิญ" +
        "เพิ่มหรือลบสมาชิก บันทึกว่าใครออกจากทริปหรือกลับมา สร้างลิงก์เชิญใหม่แทนอันเดิม (อันเดิมใช้ไม่ได้ทันที) และปิดลิงก์เชิญ Claude ไม่เห็นตัวลิงก์ คุณแชร์เองจากในแอป",
    ]);
    expect(boxesSent()).toEqual([]);
  });

  it("the money box says, in bold on its own line, that it also gives the 3 extra actions (ADR 0007 section 4)", () => {
    renderIt({ asks: ALL_BOXES });
    const also = screen.getByText("ติ๊กข้อนี้ Claude ยังทำ 3 อย่างนี้แทนคุณได้ด้วย");
    expect(also.tagName).toBe("B");
    expect(also.className).toContain("font-bold");
    expect(also.className).toContain("block");
    // Inside the money box and no other: whoever ticks it has the three actions in front of them.
    const money = screen.getAllByRole("checkbox")[1]!;
    expect(also.closest('[role="checkbox"]')).toBe(money);
    for (const line of ["ยืนยันหรือตีกลับสลิป", "เริ่มเคลียร์เงิน", "บอกว่าโอนแล้ว"]) {
      expect(screen.getByText(`• ${line}`).closest('[role="checkbox"]')).toBe(money);
    }
  });

  it("sends one `box` field with Allow per ticked box and nothing for an unticked one, wherever the boxes sit", () => {
    renderIt({ asks: ALL_BOXES });
    const [itinerary, money, members] = screen.getAllByRole("checkbox");
    expect(boxesSent()).toEqual([]);
    fireEvent.click(money!);
    expect(boxesSent()).toEqual(["money"]);
    fireEvent.click(members!);
    fireEvent.click(itinerary!);
    expect(boxesSent()).toEqual(["itinerary", "money", "members"]);
    fireEvent.click(money!);
    expect(boxesSent()).toEqual(["itinerary", "members"]);
    // Nothing else travels with Allow, and nothing at all with Don't allow.
    expect([...new FormData(screen.getByRole("button", { name: t.allow }).closest("form")!).keys()]).toEqual(["box", "box"]);
    const denyForm = screen.getByRole("button", { name: t.deny }).closest("form")!;
    expect([...new FormData(denyForm).keys()]).toEqual([]);
  });

  it("offers only the boxes the request asked for", () => {
    renderIt({ asks: ["money"] });
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(1);
    expect(boxes[0]!.textContent).toContain("บันทึกเงิน");
    expect(screen.queryByText("เขียนกำหนดการ")).toBeNull();
    expect(screen.queryByText("จัดการสมาชิกและลิงก์เชิญ")).toBeNull();
    fireEvent.click(boxes[0]!);
    expect(boxesSent()).toEqual(["money"]);
  });

  it("shows the loopback Banner only for a redirect to this computer", () => {
    renderIt();
    expect(screen.queryByText(t.loopback)).toBeNull();
    cleanup();
    renderIt({ loopback: true });
    expect(screen.getByText(t.loopback)).toBeTruthy();
  });

  it("puts an error above the buttons; a rate limit reads as the shared try-later line", () => {
    renderIt({ error: "rateLimited" });
    expect(screen.getByRole("alert").textContent).toBe(getStrings().limits.tryLater);
    cleanup();
    renderIt({ error: "tooMany" });
    expect(screen.getByRole("alert").textContent).toBe(t.tooMany);
  });
});

describe("ClaudeConsentError (SUC-29)", () => {
  it("refused names no app and has no link and no button at all (SUC-90): no way on, and none back to the client", () => {
    const { container } = render(<ClaudeConsentError kind="refused" />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("แอปนี้เชื่อมกับทริปป่วนไม่ได้");
    expect(container.textContent).not.toContain("Claude");
    expect(screen.queryAllByRole("link")).toEqual([]);
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("invalid is the screen's h1 with one way on, to My Trips, and no link back to the client", () => {
    render(<ClaudeConsentError kind="invalid" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.invalid.title);
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/"]);
  });
});
