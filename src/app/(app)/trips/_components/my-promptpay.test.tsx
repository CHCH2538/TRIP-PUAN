// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MaskedBankAccount } from "@/domain/bank-account";
import type { MaskedPromptPayId } from "@/domain/promptpay-id";
import type { MaskedReceivingMethod } from "@/domain/receiving-method";
import type { FormAction } from "../[tripId]/collections/_components/types";
import { MyPromptPayForm, MyPromptPayRow } from "./my-promptpay";

beforeAll(() => {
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
afterEach(cleanup);

// Example value only.
const MINE: MaskedReceivingMethod = { kind: "promptpay", idKind: "phone", masked: "xxx-xxx-1111" as MaskedPromptPayId, last4: "1111" };
// A bank account as the server hands it out: the bank, the last 4 digits and a short name. Fake values.
const MY_BANK: MaskedReceivingMethod = { kind: "bank", account: { bankCode: "004", last4: "7890", shortName: "บุญมา ส." } as MaskedBankAccount };
const ok = () => vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
const base = { readQr: vi.fn(), cancelHref: "/trips/t1/members", waitHours: 1 };

describe("MyPromptPayRow", () => {
  it("shows the masked account on file, linking to the screen", () => {
    render(<MyPromptPayRow current={MINE} name="ต้น" href="/promptpay?from=t1" />);
    const row = screen.getByRole("link");
    expect(row.getAttribute("href")).toBe("/promptpay?from=t1");
    expect(row.textContent).toContain("บัญชีส่วนตัวของฉัน");
    // Designer 12329: the second half says who pays into it, so it is never mistaken for the Trip account's.
    expect(row.textContent).toContain("พร้อมเพย์ ···· 1111 · เพื่อนโอนคืนให้คุณเข้าบัญชีนี้ ทุกทริป");
    // The person's own avatar leads the row, not the Trip account's Landmark in a square.
    expect(row.querySelector("svg.lucide-landmark")).toBeNull();
    expect(row.querySelector(".tp-av")).not.toBeNull();
  });

  it("says why to add one when nothing is on file", () => {
    render(<MyPromptPayRow current={null} name="ต้น" href="/promptpay" />);
    const row = screen.getByRole("link");
    expect(row.textContent).toContain("ยังไม่ได้ใส่ · ใส่ไว้ เพื่อนที่โอนคืนให้คุณจะสแกนจ่ายได้");
    // With nothing on file the dashed circle stays.
    expect(row.querySelector(".border-dashed")).not.toBeNull();
  });
});

describe("MyPromptPayForm", () => {
  it("shows the account on file as a ruled note, not a boxed field (SUC-74)", () => {
    render(<MyPromptPayForm {...base} current={MINE} saveAction={ok()} />);
    const box = screen.getByText("xxx-xxx-1111").parentElement!.parentElement!;
    expect(box.className).toContain("border-l-4");
    expect(box.className).not.toMatch(/border-2|border-dashed/);
  });

  it("says who sees it before anything is typed", () => {
    render(<MyPromptPayForm {...base} current={null} saveAction={ok()} />);
    expect(screen.getByRole("heading", { name: "ใครเห็นบ้าง" })).toBeTruthy();
    expect(screen.getByText("เฉพาะคนที่ต้องโอนให้คุณ และเฉพาะตอนเคลียร์เงิน")).toBeTruthy();
    expect(screen.getByText("ในแอปเห็นแค่ 4 ตัวท้าย คนอื่นในทริปไม่เห็น")).toBeTruthy();
  });

  // The designer's review of #286: one line for both methods, so the words above the choices stay
  // put when the person taps a choice.
  it("leads with one line that fits either Receiving method", () => {
    render(<MyPromptPayForm {...base} current={null} saveAction={ok()} />);
    const lead = "ใส่ไว้ ตอนเคลียร์เงินคนที่ต้องโอนให้คุณจะเห็นวิธีโอนในแอปเลย ไม่ต้องถามเลขบัญชีในแชต";
    expect(screen.getByText(lead)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /บัญชีธนาคาร/ }));
    expect(screen.getByText(lead)).toBeTruthy();
  });

  it("saves a first account straight away, with no sheet", async () => {
    const save = ok();
    render(<MyPromptPayForm {...base} current={null} saveAction={save} />);
    fireEvent.click(screen.getByRole("button", { name: "บันทึกบัญชีรับเงิน" }));
    expect(screen.getByText("ใช้เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก ที่ผูกพร้อมเพย์")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0898765432" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "บันทึกบัญชีรับเงิน" }));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    const sent = save.mock.calls[0]?.[1] as FormData;
    expect(sent.get("receivingMethod")).toBe("promptpay");
    expect(sent.get("promptPayId")).toBe("0898765432");
    expect(sent.get("promptPayQr")).toBeNull();
    expect(sent.get("bankAccountNumber")).toBeNull();
  });

  it("says to try again later when the server can't save PromptPay right now (SUC-53)", async () => {
    const unavailable = vi.fn<FormAction>(async () => ({ ok: false, error: "invalid", issues: [{ path: "promptPayId", code: "unavailable" }] }));
    render(<MyPromptPayForm {...base} current={null} saveAction={unavailable} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0898765432" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "บันทึกบัญชีรับเงิน" }));
    });
    expect(screen.getByText("บันทึกพร้อมเพย์ไม่ได้ตอนนี้ ลองใหม่ภายหลัง")).toBeTruthy();
  });

  it("changes through เปลี่ยน, then a sheet that says the new account waits, and what payers see until then and after", async () => {
    const save = ok();
    render(<MyPromptPayForm {...base} current={MINE} saveAction={save} removeAction={ok()} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยน" }));
    fireEvent.change(screen.getByRole("textbox", { name: "บัญชีใหม่" }), { target: { value: "0898765432" } });
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนบัญชี" }));
    expect(screen.getByRole("heading", { name: "เปลี่ยนบัญชีส่วนตัวเป็นบัญชีนี้?" })).toBeTruthy();
    expect(screen.getByText("เป็น xxx-xxx-5432")).toBeTruthy();
    // Designer 12350, in this order: every replace waits, by the wait's own number of hours (ADR 0008 §6).
    expect(within(screen.getByRole("dialog")).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "บัญชีใหม่จะเริ่มใช้ใน 1 ชั่วโมง ระหว่างนี้คนที่โอนให้คุณยังเห็นบัญชีเดิม",
      "หลังจากนั้น คนที่ยังไม่ได้โอนให้คุณจะเห็น QR ของบัญชีใหม่",
      "เงินที่คุณกดรับแล้วไม่เปลี่ยน",
      "ถ้าบัญชีเดิมผิด กดยกเลิก ลบบัญชีเดิมก่อน แล้วค่อยใส่บัญชีใหม่ ระหว่างรอคนโอนจะไม่เห็นบัญชีไหนเลย",
    ]);

    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "เปลี่ยนบัญชี" }).at(-1)!);
    });
    expect((save.mock.calls[0]?.[1] as FormData).get("promptPayId")).toBe("0898765432");
  });

  it("catches the same account before the server does, and shows the server's", async () => {
    const same = vi.fn<FormAction>(async () => ({ ok: false, error: "invalid", issues: [{ path: "promptPayId", code: "same" }] }));
    render(<MyPromptPayForm {...base} current={MINE} saveAction={same} />);
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยน" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0811111111" } });
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนบัญชี" }));
    expect(screen.getByText("เป็นบัญชีเดิม ใส่บัญชีใหม่ที่จะใช้แทน")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "เปลี่ยนบัญชีส่วนตัวเป็นบัญชีนี้?" })).toBeNull();
    expect(same).not.toHaveBeenCalled();
  });

  it("removes through a sheet that says payers get no QR, in the normal style", async () => {
    const remove = ok();
    render(<MyPromptPayForm {...base} current={MINE} saveAction={ok()} removeAction={remove} />);
    fireEvent.click(screen.getByRole("button", { name: "ลบพร้อมเพย์" }));
    expect(screen.getByRole("heading", { name: "ลบพร้อมเพย์รับเงิน?" })).toBeTruthy();
    expect(screen.getByText("คนที่ต้องโอนให้คุณจะไม่เห็น QR ต้องโอนให้คุณเอง")).toBeTruthy();
    // Adding one again is a replace: it waits, by the wait's own number of hours.
    expect(screen.getByText("ใส่ใหม่ได้ แต่ต้องรอ 1 ชั่วโมงกว่าจะเริ่มใช้")).toBeTruthy();
    expect(document.body.textContent).not.toContain("{hours}");
    const confirm = screen.getAllByRole("button", { name: "ลบพร้อมเพย์" }).at(-1)!;
    expect(confirm.className).not.toContain("tomato");
    await act(async () => {
      fireEvent.click(confirm);
    });
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("offers no remove with nothing on file", () => {
    render(<MyPromptPayForm {...base} current={null} saveAction={ok()} removeAction={ok()} />);
    expect(screen.queryByRole("button", { name: "ลบพร้อมเพย์" })).toBeNull();
  });
});

describe("MyPromptPayForm, a bank account (SUC-87)", () => {
  const chooseBank = () => fireEvent.click(screen.getByRole("radio", { name: /บัญชีธนาคาร/ }));
  const type = (bankCode: string, number: string, name: string) => {
    fireEvent.change(screen.getByRole("combobox", { name: "ธนาคาร" }), { target: { value: bankCode } });
    fireEvent.change(screen.getByRole("textbox", { name: "เลขบัญชี" }), { target: { value: number } });
    fireEvent.change(screen.getByRole("textbox", { name: "ชื่อบัญชี" }), { target: { value: name } });
  };

  it("offers the two Receiving methods, PromptPay first, and the bank fields only once chosen", () => {
    render(<MyPromptPayForm {...base} current={null} saveAction={ok()} />);
    expect(screen.getByRole("radiogroup", { name: "รับเงินทาง" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /พร้อมเพย์/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("combobox", { name: "ธนาคาร" })).toBeNull();
    chooseBank();
    expect(screen.getByRole("combobox", { name: "ธนาคาร" })).toBeTruthy();
    expect(screen.getByText("10–15 หลัก ตามสมุดบัญชี ไม่ต้องใส่ขีด")).toBeTruthy();
    expect(screen.getByText("ชื่อตามสมุดบัญชี คนโอนใช้เทียบกับชื่อที่แอปธนาคารขึ้นก่อนกดโอน")).toBeTruthy();
    // Who sees it: the bank line, and never in a LINE group.
    expect(screen.getByText("คนโอนเห็นธนาคาร 4 ตัวท้าย และชื่อย่อ เลขเต็มกับชื่อเต็มไปถึงเขาเฉพาะตอนกดคัดลอก")).toBeTruthy();
    expect(screen.getByText("ไม่ขึ้นในกลุ่ม LINE")).toBeTruthy();
    expect(screen.queryByText("ในแอปเห็นแค่ 4 ตัวท้าย คนอื่นในทริปไม่เห็น")).toBeNull();
  });

  it("says what is missing under each field, with one message for any length, and opens no sheet", () => {
    const save = ok();
    render(<MyPromptPayForm {...base} current={null} saveAction={save} />);
    chooseBank();
    fireEvent.click(screen.getByRole("button", { name: "บันทึกบัญชีรับเงิน" }));
    expect(screen.getAllByText("เลือกธนาคาร").length).toBeGreaterThan(1);
    expect(screen.getByText("เลขบัญชีต้องมี 10–15 หลัก")).toBeTruthy();
    expect(screen.getByText("ใส่ชื่อตามสมุดบัญชี")).toBeTruthy();

    type("004", "123456789", "บุญมา <b>");
    fireEvent.click(screen.getByRole("button", { name: "บันทึกบัญชีรับเงิน" }));
    expect(screen.getByText("เลขบัญชีต้องมี 10–15 หลัก")).toBeTruthy();
    expect(screen.getByText(/ใช้ได้เฉพาะตัวอักษร/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("reads the bank, the whole number and the whole name back before saving, a first account too", async () => {
    const save = ok();
    render(<MyPromptPayForm {...base} current={null} saveAction={save} />);
    chooseBank();
    type("004", "123-456-7890", "  บุญมา  สมใจ ");
    fireEvent.click(screen.getByRole("button", { name: "บันทึกบัญชีรับเงิน" }));
    const sheet = screen.getByRole("dialog", { name: "เช็กบัญชีก่อนบันทึก" });
    expect(sheet.textContent).toContain("ถ้าเลขผิด เงินที่เพื่อนโอนจะเข้าบัญชีอื่น");
    // As the server will keep them: digits only, the name tidied.
    expect(sheet.textContent).toContain("กสิกรไทย");
    expect(sheet.textContent).toContain("1234567890");
    expect(sheet.textContent).toContain("บุญมา สมใจ");
    expect(save).not.toHaveBeenCalled();

    // Going back keeps what was typed and sends nothing.
    fireEvent.click(screen.getByRole("button", { name: "กลับไปแก้" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((screen.getByRole("textbox", { name: "เลขบัญชี" }) as HTMLInputElement).value).toBe("123-456-7890");
    expect(save).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "บันทึกบัญชีรับเงิน" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ถูกต้อง บันทึก" }));
    });
    const sent = save.mock.calls[0]?.[1] as FormData;
    expect(sent.get("receivingMethod")).toBe("bank");
    expect(sent.get("bankCode")).toBe("004");
    expect(sent.get("bankAccountNumber")).toBe("123-456-7890");
    expect(sent.get("bankAccountName")).toBe("  บุญมา  สมใจ ");
    // One method at a time: no PromptPay field goes with it.
    expect(sent.get("promptPayId")).toBeNull();
    expect(sent.get("promptPayQr")).toBeNull();
  });

  // The designer's follow-up from the #279 review: a replace with a bank account goes through this
  // sheet alone, so it is where the person must read that the new account waits.
  it("replacing an account with a bank account: under the read-back, the sheet says the new one waits, by the wait's own hours", () => {
    for (const current of [MINE, MY_BANK]) {
      render(<MyPromptPayForm {...base} waitHours={2} current={current} saveAction={ok()} removeAction={ok()} />);
      fireEvent.click(screen.getByRole("button", { name: "เปลี่ยน" }));
      chooseBank();
      type("014", "1234567890", "บุญมา สมใจ");
      fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนบัญชี" }));
      const sheet = screen.getByRole("dialog", { name: "เช็กบัญชีก่อนบันทึก" });
      const text = sheet.textContent ?? "";
      const waits = "บัญชีใหม่จะเริ่มใช้ใน 2 ชั่วโมง ระหว่างนี้คนที่โอนให้คุณยังเห็นบัญชีเดิม";
      expect(within(sheet).getByText(waits)).toBeTruthy();
      expect(text.indexOf(waits)).toBeGreaterThan(text.indexOf("บุญมา สมใจ"));
      cleanup();
    }
  });

  it("a first account does not wait, and its read-back sheet says nothing of a wait", () => {
    render(<MyPromptPayForm {...base} current={null} saveAction={ok()} />);
    chooseBank();
    type("004", "1234567890", "บุญมา สมใจ");
    fireEvent.click(screen.getByRole("button", { name: "บันทึกบัญชีรับเงิน" }));
    const sheet = screen.getByRole("dialog", { name: "เช็กบัญชีก่อนบันทึก" });
    expect(sheet.textContent).toContain("1234567890");
    expect(sheet.textContent).not.toContain("บัญชีใหม่จะเริ่มใช้ใน");
    expect(sheet.textContent).not.toContain("บัญชีนี้จะเริ่มใช้ใน");
    expect(within(sheet).queryByRole("listitem")).toBeNull();
  });

  // The designer's review of #286: after a remove nothing is in use, yet the next account waits (the row
  // stays: ADR 0008 §6). The page says so; the sheet only repeats it, with the wait's own hours.
  it("a bank account set after a remove: under the read-back, the sheet says it waits and payers see no account meanwhile", () => {
    render(<MyPromptPayForm {...base} waitHours={2} current={null} waitsAfterRemove saveAction={ok()} />);
    chooseBank();
    type("004", "1234567890", "บุญมา สมใจ");
    fireEvent.click(screen.getByRole("button", { name: "บันทึกบัญชีรับเงิน" }));
    const sheet = screen.getByRole("dialog", { name: "เช็กบัญชีก่อนบันทึก" });
    const text = sheet.textContent ?? "";
    const waits = "บัญชีนี้จะเริ่มใช้ใน 2 ชั่วโมง ระหว่างนี้คนที่โอนให้คุณยังไม่เห็นบัญชีของคุณ";
    expect(within(sheet).getByText(waits)).toBeTruthy();
    expect(text.indexOf(waits)).toBeGreaterThan(text.indexOf("บุญมา สมใจ"));
    // No old account to still see.
    expect(text).not.toContain("บัญชีใหม่จะเริ่มใช้ใน");
    expect(within(sheet).getAllByRole("listitem")).toHaveLength(1);
  });

  it("a PromptPay set after a remove opens no sheet, as before: the save goes straight to the server", async () => {
    const save = ok();
    render(<MyPromptPayForm {...base} current={null} waitsAfterRemove saveAction={save} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "0898765432" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "บันทึกบัญชีรับเงิน" }));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("shows the server's answer under the field it names, and the sheet steps aside", async () => {
    const refused = vi.fn<FormAction>(async () => ({
      ok: false,
      error: "invalid",
      issues: [
        { path: "bankCode", code: "unknown" },
        { path: "bankAccountNumber", code: "same" },
        { path: "bankAccountName", code: "invalid" },
      ],
    }));
    render(<MyPromptPayForm {...base} current={null} saveAction={refused} />);
    chooseBank();
    type("004", "1234567890", "บุญมา สมใจ");
    fireEvent.click(screen.getByRole("button", { name: "บันทึกบัญชีรับเงิน" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ถูกต้อง บันทึก" }));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("เป็นบัญชีเดิม ใส่บัญชีใหม่ที่จะใช้แทน")).toBeTruthy();
    expect(screen.getByText(/ใช้ได้เฉพาะตัวอักษร/)).toBeTruthy();
    // What was typed is still there to fix.
    expect((screen.getByRole("textbox", { name: "ชื่อบัญชี" }) as HTMLInputElement).value).toBe("บุญมา สมใจ");
    expect((screen.getByRole("combobox", { name: "ธนาคาร" }) as HTMLSelectElement).value).toBe("004");
  });

  it("shows a bank account on file by bank, last 4 digits and short name only", () => {
    render(<MyPromptPayForm {...base} current={MY_BANK} saveAction={ok()} removeAction={ok()} />);
    expect(screen.getByText("กสิกรไทย ···· 7890")).toBeTruthy();
    expect(screen.getByText("บุญมา ส.")).toBeTruthy();
    expect(screen.getByText("กสิกรไทย ลงท้าย 7890")).toBeTruthy();
    // เปลี่ยน opens on the method on file, with empty fields: the saved values never come back.
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยน" }));
    expect(screen.getByRole("radio", { name: /บัญชีธนาคาร/ }).getAttribute("aria-checked")).toBe("true");
    expect((screen.getByRole("textbox", { name: "เลขบัญชี" }) as HTMLInputElement).value).toBe("");
  });

  it("switches from a bank account to PromptPay through the change sheet, naming both masked", async () => {
    const save = ok();
    render(<MyPromptPayForm {...base} current={MY_BANK} saveAction={save} />);
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยน" }));
    fireEvent.click(screen.getByRole("radio", { name: /พร้อมเพย์/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "บัญชีใหม่" }), { target: { value: "0898765432" } });
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนบัญชี" }));
    expect(screen.getByText("จาก กสิกรไทย ···· 7890")).toBeTruthy();
    expect(screen.getByText("เป็น xxx-xxx-5432")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "เปลี่ยนบัญชี" }).at(-1)!);
    });
    const sent = save.mock.calls[0]?.[1] as FormData;
    expect(sent.get("receivingMethod")).toBe("promptpay");
    expect(sent.get("bankCode")).toBeNull();
  });

  it("removes a bank account in its own words", async () => {
    const remove = ok();
    render(<MyPromptPayForm {...base} current={MY_BANK} saveAction={ok()} removeAction={remove} />);
    fireEvent.click(screen.getByRole("button", { name: "ลบบัญชีธนาคาร" }));
    expect(screen.getByRole("heading", { name: "ลบบัญชีธนาคารนี้?" })).toBeTruthy();
    expect(screen.getByText("คนที่ต้องโอนให้คุณจะไม่เห็นเลขบัญชี ต้องถามคุณเอง")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "ลบบัญชีธนาคาร" }).at(-1)!);
    });
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe("MyPromptPayRow, a bank account (SUC-87)", () => {
  it("shows the bank and the last 4 digits", () => {
    render(<MyPromptPayRow current={MY_BANK} name="ต้น" href="/promptpay" />);
    expect(screen.getByRole("link").textContent).toContain("กสิกรไทย ···· 7890 · เพื่อนโอนคืนให้คุณเข้าบัญชีนี้ ทุกทริป");
  });
});
