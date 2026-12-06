// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { StringsProvider } from "@/strings/client";
import { en } from "@/strings/en";
import type { LowerCollectionState } from "../../actions";
import { LowerCollectionSheet, type LowerAction, type LowerSheetMember } from "./lower-collection-sheet";

const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace, refresh }) }));

beforeAll(() => {
  // The sheet (vaul) asks for these; jsdom has neither.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  replace.mockReset();
  refresh.mockReset();
});
afterEach(cleanup);

const CLOSE = "/trips/t1/collections/c1";
const ok: LowerAction = async () => ({ ok: true });
const baht = (n: number) => n * 100;

/** ฿4,000 each. ต้น paid in full, กาย part paid, มิว has her own ฿2,500, ชิน is exempt, น้อง has left and still owes. */
const members: LowerSheetMember[] = [
  { memberId: "m1", displayName: "ต้น", owedSatang: baht(4_000), paidSatang: baht(4_000) },
  { memberId: "m2", displayName: "บอม", owedSatang: baht(4_000), paidSatang: 0 },
  { memberId: "m3", displayName: "กาย", owedSatang: baht(4_000), paidSatang: baht(1_000) },
  { memberId: "m4", displayName: "มิว", owedSatang: baht(2_500), paidSatang: 0 },
  { memberId: "m5", displayName: "ชิน", owedSatang: 0, paidSatang: 0 },
  { memberId: "m6", displayName: "น้อง", owedSatang: baht(4_000), paidSatang: 0, isLeft: true },
];
const same = members.filter((m) => m.memberId === "m1" || m.memberId === "m2");

function renderSheet({ action = vi.fn(ok), rows = members, locale = "th" }: { action?: LowerAction; rows?: LowerSheetMember[]; locale?: "th" | "en" } = {}) {
  const sheet = <LowerCollectionSheet collection={{ name: "ค่าที่พัก", amountSatang: baht(4_000) }} members={rows} action={action} closeHref={CLOSE} />;
  render(locale === "en" ? <StringsProvider strings={en} locale="en">{sheet}</StringsProvider> : sheet);
  return action;
}

const amountInput = () => document.querySelector<HTMLInputElement>('input[name="amount"]')!;
const type = (text: string) => fireEvent.change(amountInput(), { target: { value: text } });
const submit = () =>
  act(async () => {
    fireEvent.submit(document.querySelector("form")!);
  });
const chooseOne = () => fireEvent.click(screen.getByRole("radio", { name: "คนเดียว" }));
const choose = (name: string) => fireEvent.click(screen.getByRole("radio", { name: new RegExp(name) }));
const summaryBlock = () => document.querySelector('[role="status"]')!;
const posted = (action: LowerAction) => vi.mocked(action).mock.calls[0]![1];

describe("LowerCollectionSheet: for everyone", () => {
  it("opens on everyone, empty, naming the Collection and what it asks now when everyone owes the same", () => {
    renderSheet({ rows: same });
    expect(screen.getByRole("heading", { name: "ลดจำนวนเงิน" })).toBeTruthy();
    expect(screen.getByText("ค่าที่พัก · ตอนนี้ ฿4,000 ต่อคน")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "ทุกคน" }).getAttribute("aria-checked")).toBe("true");
    expect(amountInput().value).toBe("");
    expect(screen.getByLabelText("จำนวนใหม่ต่อคน")).toBe(amountInput());
    expect(screen.getByText("ตอนนี้ ฿4,000 · ใส่น้อยกว่านี้")).toBeTruthy();
    expect(summaryBlock().textContent).toBe("");
  });

  it("drops 'ตอนนี้ … ต่อคน' from the first line when amounts differ per person", () => {
    renderSheet();
    expect(screen.getByText("ค่าที่พัก")).toBeTruthy();
    expect(screen.queryByText(/ตอนนี้ ฿4,000 ต่อคน/)).toBeNull();
  });

  it("says what it cannot undo, and that it goes into the Change history with no LINE message", () => {
    renderSheet();
    expect(screen.getByText("ลดแล้วเพิ่มกลับไม่ได้ ถ้าต้องเก็บเพิ่ม ให้เริ่มรอบเก็บเงินใหม่")).toBeTruthy();
    expect(screen.getByText("การลดจะอยู่ในประวัติการแก้ไขที่ทุกคนเห็น ไม่มีข้อความในกลุ่ม LINE")).toBeTruthy();
    expect(screen.getByRole("button", { name: "ลดจำนวนเงิน" })).toBeTruthy();
  });

  it("works out the summary from the rows it has: totals, who paid more, and who stays", () => {
    renderSheet();
    type("3,000");
    // Old 4,000 x 4 + 2,500 + 0 = 18,500; new 3,000 x 4 + 2,500 + 0 = 14,500. ต้น paid 4,000: 1,000 over. มิว and ชิน stay.
    const lines = [...summaryBlock().querySelectorAll("p")].map((p) => p.textContent);
    expect(lines).toEqual([
      "รวมที่ต้องเก็บ ฿18,500 → ฿14,500",
      "1 คนจ่ายแล้ว จะจ่ายเกินคนละ ฿1,000 · นับคืนตอนเคลียร์เงิน",
      "2 คนที่ตั้งไว้ต่ำกว่านี้ ไม่เปลี่ยน",
    ]);
    expect(summaryBlock().querySelector("p")!.className).toContain("font-bold");
    expect(summaryBlock().querySelector("p:last-child")!.className).toContain("text-ink-muted");
    expect(summaryBlock().firstElementChild!.className).toContain("border-l-4");
    // Counts only: no names.
    expect(summaryBlock().textContent).not.toMatch(/ต้น|บอม|กาย|มิว|ชิน|น้อง/);
  });

  it("shows only the lines that apply, and drops 'คนละ' when the extras differ", () => {
    renderSheet({ rows: same });
    type("3,000");
    expect([...summaryBlock().querySelectorAll("p")].map((p) => p.textContent)).toEqual([
      "รวมที่ต้องเก็บ ฿8,000 → ฿6,000",
      "1 คนจ่ายแล้ว จะจ่ายเกินคนละ ฿1,000 · นับคืนตอนเคลียร์เงิน",
    ]);
    cleanup();
    renderSheet({ rows: [...same, { memberId: "m7", displayName: "เจ", owedSatang: baht(4_000), paidSatang: baht(3_500) }] });
    type("3,000");
    expect([...summaryBlock().querySelectorAll("p")].map((p) => p.textContent)).toContain("2 คนจ่ายแล้ว จะจ่ายเกิน · นับคืนตอนเคลียร์เงิน");
  });

  it.each(["", "0", "4,000", "5,000", "1,00"])("shows no summary for %j: it is not a lower amount", (text) => {
    renderSheet();
    type(text);
    expect(summaryBlock().textContent).toBe("");
  });

  it("posts the typed baht and the amount the screen showed (`expected`, in satang), and no Member", async () => {
    const action = renderSheet();
    type("3,000");
    await submit();
    expect(action).toHaveBeenCalledTimes(1);
    const data = posted(action);
    expect(data.get("amount")).toBe("3,000");
    expect(data.get("expected")).toBe("400000");
    expect(data.has("memberId")).toBe(false);
    expect(data.has("expectedSatang")).toBe(false);
    // Saved: back to the Collection, which says it in a toast.
    expect(replace).toHaveBeenCalledWith(`${CLOSE}?lowered=all`, { scroll: false });
  });
});

describe("LowerCollectionSheet: for one Member", () => {
  it("lists every Member who owes more than ฿0, Left ones too, and leaves exempt Members out", () => {
    renderSheet();
    chooseOne();
    const names = screen.getAllByRole("radio").slice(2).map((radio) => radio.textContent);
    expect(names).toEqual([
      "ต้น จ่ายแล้ว ฿4,000",
      "บอม ต้องจ่าย ฿4,000",
      "กาย จ่ายแล้ว ฿1,000 · เหลือ ฿3,000",
      "มิว ต้องจ่าย ฿2,500",
      "น้อง ออกจากทริปแล้วต้องจ่าย ฿4,000",
    ]);
    expect(screen.queryByRole("radio", { name: /ชิน/ })).toBeNull();
    // Nobody is chosen yet, so there is no amount box.
    expect(amountInput()).toBeNull();
  });

  it("asks for the new amount by name, with what they owe now, and says what a payer gets back", () => {
    renderSheet();
    chooseOne();
    choose("ต้น");
    expect(screen.getByLabelText("จำนวนใหม่ของต้น")).toBe(amountInput());
    expect(screen.getByText("ตอนนี้ต้องจ่าย ฿4,000 · ใส่ 0 ถ้าไม่ต้องจ่ายรอบนี้")).toBeTruthy();
    type("1,000");
    expect(summaryBlock().textContent).toBe("ต้นจ่ายแล้ว ฿4,000 จะจ่ายเกิน ฿3,000 · นับคืนตอนเคลียร์เงิน");
    type("0");
    expect(summaryBlock().textContent).toBe("ต้นจ่ายแล้ว ฿4,000 จะจ่ายเกิน ฿4,000 · นับคืนตอนเคลียร์เงิน");
    type("4,000");
    expect(summaryBlock().textContent).toBe("");
  });

  it("has no summary for a Member who paid nothing or no more than the new amount", () => {
    renderSheet();
    chooseOne();
    choose("บอม");
    type("0");
    expect(summaryBlock().textContent).toBe("");
    choose("กาย");
    type("1,000");
    expect(summaryBlock().textContent).toBe("");
  });

  it("posts the Member, the amount (0 is allowed) and what that Member owes now as `expected`", async () => {
    const action = renderSheet();
    chooseOne();
    choose("มิว");
    type("0");
    await submit();
    const data = posted(action);
    expect(data.get("memberId")).toBe("m4");
    expect(data.get("amount")).toBe("0");
    // The Member's own ฿2,500, not the Collection's ฿4,000.
    expect(data.get("expected")).toBe("250000");
    expect(replace).toHaveBeenCalledWith(`${CLOSE}?lowered=m4`, { scroll: false });
  });

  it("starts the amount again when another Member is chosen, and sends that Member's own amount", async () => {
    const action = renderSheet();
    chooseOne();
    choose("มิว");
    type("100");
    choose("บอม");
    expect(amountInput().value).toBe("");
    type("100");
    await submit();
    expect(posted(action).get("memberId")).toBe("m2");
    expect(posted(action).get("expected")).toBe("400000");
  });

  it("asks to choose a person, and sends nothing, rather than lowering for everyone", async () => {
    const action = renderSheet();
    chooseOne();
    await submit();
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByText("เลือกคนที่จะลด")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("แก้ 1 ช่องก่อนบันทึก");
    expect(screen.getByRole("radiogroup", { name: "เลือกคน" }).getAttribute("aria-invalid")).toBe("true");
  });

  it("goes back to everyone with an empty amount", () => {
    renderSheet();
    chooseOne();
    choose("ต้น");
    type("100");
    fireEvent.click(screen.getByRole("radio", { name: "ทุกคน" }));
    expect(screen.queryByRole("radio", { name: /ต้น/ })).toBeNull();
    expect(amountInput().value).toBe("");
  });
});

describe("LowerCollectionSheet: errors", () => {
  it.each([
    ["", "ใส่จำนวนใหม่"],
    // The box drops letters as they are typed; a number with its commas in the wrong place is the one that gets here.
    ["1,00", "ใส่เป็นตัวเลข เช่น 3,000"],
    ["0", "ใส่จำนวนเงินมากกว่า ฿0"],
    ["4,000", "ใส่น้อยกว่า ฿4,000 (ลดได้อย่างเดียว)"],
    ["4,500", "ใส่น้อยกว่า ฿4,000 (ลดได้อย่างเดียว)"],
  ])("for everyone, answers %j in the browser with %s, under the field, and sends nothing", async (text, message) => {
    const action = renderSheet();
    type(text);
    await submit();
    expect(action).not.toHaveBeenCalled();
    expect(amountInput().getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(amountInput().getAttribute("aria-describedby")!)!.textContent).toBe(message);
    expect(screen.getByRole("alert").textContent).toBe("แก้ 1 ช่องก่อนบันทึก");
    expect(document.activeElement).toBe(amountInput());
  });

  it("for one Member, an amount that is not lower says the Member's own amount, and 0 is a fine amount", async () => {
    const action = renderSheet();
    chooseOne();
    choose("มิว");
    type("2,500");
    await submit();
    expect(screen.getByText("ใส่น้อยกว่า ฿2,500 (ลดได้อย่างเดียว)")).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
    type("0");
    await submit();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("takes an error off once the person types again", async () => {
    renderSheet();
    type("1,00");
    await submit();
    expect(screen.getByText("ใส่เป็นตัวเลข เช่น 3,000")).toBeTruthy();
    type("3");
    expect(screen.queryByText("ใส่เป็นตัวเลข เช่น 3,000")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  const refused = (error: Extract<LowerCollectionState, { ok: false }>["error"]): LowerAction => vi.fn(async () => ({ ok: false, error }));

  it.each([
    ["empty", "ใส่จำนวนใหม่"],
    ["not_number", "ใส่เป็นตัวเลข เช่น 3,000"],
    ["too_small", "ใส่จำนวนเงินมากกว่า ฿0"],
    ["not_lower", "ใส่น้อยกว่า ฿4,000 (ลดได้อย่างเดียว)"],
    ["amount_changed", "จำนวนเงินรอบนี้เพิ่งเปลี่ยน ดูจำนวนใหม่แล้วลองอีกครั้ง"],
  ] as const)("shows the server's %s under the field, keeping what was typed", async (error, message) => {
    renderSheet({ action: refused(error) });
    type("3,000");
    await submit();
    expect(document.getElementById(amountInput().getAttribute("aria-describedby")!)!.textContent).toBe(message);
    expect(amountInput().value).toBe("3,000");
    expect(replace).not.toHaveBeenCalled();
  });

  it("for one Member, the server's too_small is 'ใส่ 0 ขึ้นไป'", async () => {
    renderSheet({ action: refused("too_small") });
    chooseOne();
    choose("ต้น");
    type("1");
    await submit();
    expect(screen.getByText("ใส่ 0 ขึ้นไป")).toBeTruthy();
  });

  it("reads the page again when the amount changed meanwhile, and only then", async () => {
    renderSheet({ action: refused("amount_changed") });
    type("3,000");
    await submit();
    expect(refresh).toHaveBeenCalledTimes(1);
    cleanup();
    refresh.mockReset();
    renderSheet({ action: refused("not_lower") });
    type("3,000");
    await submit();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says the Settlement has started, in a banner", async () => {
    renderSheet({ action: refused("settlement_started") });
    type("3,000");
    await submit();
    expect(screen.getByRole("alert").textContent).toBe("ตอนนี้กำลังเคลียร์เงินอยู่ ลดจำนวนเงินไม่ได้แล้ว");
    expect(amountInput().getAttribute("aria-invalid")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it.each(["forbidden", "failed", "invalid"] as const)("shows one generic line for %s", async (error) => {
    renderSheet({ action: refused(error) });
    type("3,000");
    await submit();
    expect(screen.getByRole("alert").textContent).toBe("บันทึกไม่สำเร็จ ลองอีกครั้ง");
    expect(amountInput().value).toBe("3,000");
  });

  it("says to try again in a moment when it is rate limited", async () => {
    renderSheet({ action: refused("rate_limited") });
    type("3,000");
    await submit();
    expect(screen.getByRole("alert").textContent).toBe("ลองใหม่อีกครั้งในอีกสักครู่");
  });

  it("says each of them in English", async () => {
    const cases = [
      ["empty", "Enter the new amount"],
      ["not_number", "Enter a number, e.g. 3,000"],
      ["too_small", "Enter an amount above ฿0"],
      ["not_lower", "Enter less than ฿4,000 (it can only go down)"],
      ["amount_changed", "This Collection's amount just changed. Check the new amount and try again."],
    ] as const;
    for (const [error, message] of cases) {
      renderSheet({ action: refused(error), locale: "en" });
      type("3,000");
      await submit();
      expect(document.getElementById(amountInput().getAttribute("aria-describedby")!)!.textContent).toBe(message);
      cleanup();
    }
    renderSheet({ action: refused("settlement_started"), locale: "en" });
    type("3,000");
    await submit();
    expect(screen.getByRole("alert").textContent).toBe("The Settlement has started, so the amount can't be lowered.");
    cleanup();

    renderSheet({ locale: "en" });
    fireEvent.click(screen.getByRole("radio", { name: "One person" }));
    await submit();
    expect(screen.getByText("Choose a person")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("Fix 1 field to save");
  });
});
