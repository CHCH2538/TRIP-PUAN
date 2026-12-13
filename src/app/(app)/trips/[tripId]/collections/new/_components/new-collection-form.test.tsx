// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { redirect as realRedirect } from "next/dist/client/components/redirect";
import type { FormAction } from "../../_components/types";
import { NewCollectionForm } from "./new-collection-form";

beforeAll(() => {
  // jsdom has no ResizeObserver; the "เก็บกี่ครั้ง" choice (ADR 0012) measures itself with one.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);

const members = [
  { memberId: "m1", displayName: "ต้น" },
  { memberId: "m2", displayName: "กาย" },
  { memberId: "m3", displayName: "นุ่น" },
];

const ok: FormAction = async () => ({ ok: true, data: undefined });

function renderForm(action = vi.fn(ok)) {
  render(<NewCollectionForm members={members} collectionNumber={2} defaultDueDate="2027-01-15" action={action} />);
  return action;
}

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function submit() {
  await act(async () => {
    fireEvent.submit(screen.getByRole("button", { name: "เริ่มเก็บเงิน" }).closest("form")!);
  });
}

describe("NewCollectionForm", () => {
  it("shows the live total as the amount is typed", () => {
    renderForm();
    expect(screen.getByText("ทุกคนจ่ายเท่ากัน ปรับรายคนได้ข้างล่าง")).toBeTruthy();
    type("จำนวนต่อคน", "1,500");
    expect(screen.getByText("รวม ฿4,500 จาก 3 คน")).toBeTruthy();
    type("จำนวนต่อคน", "abc");
    expect(screen.queryByText(/^รวม/)).toBeNull();
  });

  it("under the name, says the default name and that the name shows in the LINE group (SUC-64)", () => {
    renderForm();
    expect(screen.getByText("ไม่ใส่ จะใช้ชื่อ เก็บเงินรอบที่ 2 · ชื่อนี้ขึ้นในกลุ่ม LINE ด้วย อย่าใส่ชื่อคน")).toBeTruthy();
  });

  it("lets one Member's amount differ, and 0 takes them out of the count", () => {
    renderForm();
    type("จำนวนต่อคน", "1,000");
    const toggle = screen.getByRole("button", { name: "ปรับจำนวนรายคน" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    type("จำนวนของกาย", "2,500");
    expect(screen.getByText("รวม ฿4,500 จาก 3 คน")).toBeTruthy();
    type("จำนวนของนุ่น", "0");
    expect(screen.getByText("รวม ฿3,500 จาก 2 คน")).toBeTruthy();
    expect(screen.getByText("ปรับแล้ว 2 คน")).toBeTruthy();
  });

  it("sends amount.<memberId> only for changed Members", async () => {
    const action = renderForm();
    type("จำนวนต่อคน", "1,000");
    fireEvent.click(screen.getByRole("button", { name: "ปรับจำนวนรายคน" }));
    type("จำนวนของกาย", "0");
    await submit();
    const data = action.mock.calls[0]![1];
    expect(data.get("amount")).toBe("1,000");
    expect(data.get("dueDate")).toBe("2027-01-15");
    expect(data.get("name")).toBe("");
    expect(data.get("amount.m2")).toBe("0");
    expect(data.has("amount.m1")).toBe(false);
    expect(data.has("amount.m3")).toBe(false);
  });

  it("shows each issue under its field, a summary, and opens the list for a per-Member issue", async () => {
    renderForm(
      vi.fn<FormAction>(async () => ({
        ok: false,
        error: "invalid",
        issues: [
          { path: "amount", code: "too_small" },
          { path: "dueDate", code: "past" },
          { path: "amount.m3", code: "invalid" },
          { path: "name", code: "too_long" },
        ],
      })),
    );
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("แก้ 4 ช่องก่อนเริ่มเก็บเงิน");
    expect(screen.getByLabelText("จำนวนต่อคน").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("ใส่จำนวนเงินมากกว่า ฿0")).toBeTruthy();
    expect(screen.getByText("วันครบกำหนดต้องเป็นวันนี้หรือหลังจากนี้")).toBeTruthy();
    expect(screen.getByText("ชื่อยาวไป ตัดให้สั้นลง")).toBeTruthy();
    expect(screen.getByRole("button", { name: "ปรับจำนวนรายคน" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByLabelText("จำนวนของนุ่น").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("ใส่เป็นตัวเลข หรือ 0 ถ้าไม่ต้องจ่าย")).toBeTruthy();
  });

  it("shows one generic line when the action failed or was refused", async () => {
    renderForm(vi.fn<FormAction>(async () => ({ ok: false, error: "forbidden" })));
    await submit();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("บันทึกไม่สำเร็จ ลองอีกครั้ง"));
  });

  it("keeps what was typed after an error", async () => {
    renderForm(vi.fn<FormAction>(async () => ({ ok: false, error: "failed" })));
    type("จำนวนต่อคน", "1,000");
    await submit();
    expect((screen.getByLabelText("จำนวนต่อคน") as HTMLInputElement).value).toBe("1,000");
  });

  describe("keeps what was typed across a deploy (SUC-78)", () => {
    const key = () => `tp-draft:new-collection:${window.location.pathname}`;
    const notice = "แอปเพิ่งอัปเดต ใส่ที่พิมพ์ไว้ให้แล้ว ตรวจดูแล้วกดปุ่มด้านล่างอีกครั้ง";
    afterEach(() => window.sessionStorage.clear());

    it("writes a draft of the shared amount, due date and name before the call, and nothing per Member", async () => {
      const action = vi.fn<FormAction>(async () => {
        throw new Error("Failed to find Server Action");
      });
      renderForm(action);
      type("จำนวนต่อคน", "1,000");
      type("ชื่อรอบ (ไม่ใส่ก็ได้)", "ค่าที่พัก");
      fireEvent.click(screen.getByRole("button", { name: "ปรับจำนวนรายคน" }));
      type("จำนวนของกาย", "2,500");
      try {
        await submit();
      } catch {
        // Expected: React rethrows what the action threw.
      }
      expect(action).toHaveBeenCalledTimes(1);
      expect(JSON.parse(window.sessionStorage.getItem(key())!).values).toEqual({ amount: "1,000", dueDate: "2027-01-15", name: "ค่าที่พัก" });
    });

    it("clears the draft once the server has answered", async () => {
      renderForm();
      type("จำนวนต่อคน", "1,000");
      await submit();
      expect(window.sessionStorage.getItem(key())).toBeNull();
    });

    it("clears the draft when the action ends in a real redirect()", async () => {
      const action = vi.fn<FormAction>(async () => realRedirect("/trips/t1/collections/c1"));
      renderForm(action);
      type("จำนวนต่อคน", "1,000");
      try {
        await submit();
      } catch {
        // Expected: React rethrows the redirect, as the app's router would take it.
      }
      expect(action).toHaveBeenCalledTimes(1);
      expect(window.sessionStorage.getItem(key())).toBeNull();
    });

    it("restores a fresh draft once, with the notice, and drops it", async () => {
      window.sessionStorage.setItem(
        key(),
        JSON.stringify({ savedAt: Date.now(), values: { amount: "1,000", dueDate: "2027-02-01", name: "ค่าที่พัก", "amount.m2": "9" } }),
      );
      renderForm();
      expect(await screen.findByText(notice)).toBeTruthy();
      expect((screen.getByLabelText("จำนวนต่อคน") as HTMLInputElement).value).toBe("1,000");
      expect((screen.getByLabelText("ชื่อรอบ (ไม่ใส่ก็ได้)") as HTMLInputElement).value).toBe("ค่าที่พัก");
      expect((screen.getByLabelText("จำนวนของกาย") as HTMLInputElement).value).toBe("");
      expect(window.sessionStorage.getItem(key())).toBeNull();
    });

    it("does not restore a draft older than 10 minutes", () => {
      window.sessionStorage.setItem(key(), JSON.stringify({ savedAt: Date.now() - 10 * 60 * 1000, values: { amount: "1,000" } }));
      renderForm();
      expect(screen.queryByText(notice)).toBeNull();
      expect((screen.getByLabelText("จำนวนต่อคน") as HTMLInputElement).value).toBe("");
    });
  });

  it("top-up: prefills the suggested amount and says it covers the Shortfall", async () => {
    const action = vi.fn(ok);
    render(
      <NewCollectionForm
        members={members}
        collectionNumber={3}
        topUp={{ shortfallSatang: 324_000, suggestedPerMemberSatang: 108_000 }}
        action={action}
      />,
    );
    expect(screen.getByText("เก็บเพิ่มเพื่อปิดเงินที่ขาด ฿3,240")).toBeTruthy();
    // A note carries a left rule, not a boxed outline that reads like a field or a card (SUC-74).
    expect(screen.getByText("เก็บเพิ่มเพื่อปิดเงินที่ขาด ฿3,240").closest("p")!.className).toContain("border-l-4");
    expect(screen.getByText("เก็บเพิ่มเพื่อปิดเงินที่ขาด ฿3,240").closest("p")!.className).not.toMatch(/border-2|border-dashed/);
    expect((screen.getByLabelText("จำนวนต่อคน") as HTMLInputElement).value).toBe("1,080");
    expect(screen.getByText("รวม ฿3,240 จาก 3 คน")).toBeTruthy();
    // The default name stays "เก็บเงินรอบที่ N".
    expect(screen.getByLabelText("ชื่อรอบ (ไม่ใส่ก็ได้)").getAttribute("placeholder")).toBe("เก็บเงินรอบที่ 3");
    await submit();
    expect(action.mock.calls[0]![1].get("amount")).toBe("1,080");
  });

  it("without a top-up, the amount starts empty and there is no Shortfall line", () => {
    renderForm();
    expect((screen.getByLabelText("จำนวนต่อคน") as HTMLInputElement).value).toBe("");
    expect(screen.queryByText(/ปิดยอดที่ขาด/)).toBeNull();
  });
});

describe("NewCollectionForm: every month (ADR 0012)", () => {
  it("shows the plan as it is typed and sends the two stops with repeat=monthly", async () => {
    const action = renderForm();
    fireEvent.click(screen.getByRole("radio", { name: "ทุกเดือน" }));
    type("จำนวนต่อคนต่อเดือน", "500");
    fireEvent.change(screen.getByLabelText("ครบกำหนดครั้งแรก"), { target: { value: "2027-01-31" } });
    type(/เก็บจนครบคนละ/, "1200");
    expect(screen.getByText(/เก็บ 3 ครั้ง ครั้งสุดท้าย/)).toBeTruthy();
    await act(async () => {
      fireEvent.submit(screen.getByRole("button", { name: "เริ่มเก็บทุกเดือน" }).closest("form")!);
    });
    const sent = action.mock.calls[0]![1] as FormData;
    expect(sent.get("repeat")).toBe("monthly");
    expect(sent.get("target")).toBe("1200");
    expect(sent.get("untilDate")).toBe("");
  });

  it("offers no monthly choice on a Shortfall top-up", () => {
    render(
      <NewCollectionForm
        members={members}
        collectionNumber={2}
        defaultDueDate="2027-01-15"
        topUp={{ shortfallSatang: 120_000, suggestedPerMemberSatang: 40_000 }}
        action={vi.fn(ok)}
      />,
    );
    expect(screen.queryByRole("radio", { name: "ทุกเดือน" })).toBeNull();
  });
});
