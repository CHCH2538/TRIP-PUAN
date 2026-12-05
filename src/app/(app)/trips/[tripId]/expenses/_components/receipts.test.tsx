// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ReceiptField, receiptIssue } from "./receipt-field";
import { ReceiptMarkedTitle, ReceiptMissingPill, ReceiptWaivedLine } from "./receipt-mark";
import { ExpenseReceipt } from "./receipt-section";
import { safeReceiptSrc } from "./receipt-src";
import { ReceiptThumb } from "./receipt-viewer";
import { UndoReceiptWaiver, WaiveReceiptSheet } from "./receipt-waiver";
import { getStrings } from "@/strings";
import type { ExpenseActionResult, ExpenseFormAction } from "./types";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace }) }));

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
afterEach(() => {
  cleanup();
  replace.mockReset();
});

const photo = () => new File(["x"], "receipt.jpg", { type: "image/jpeg" });
const pick = async (file = photo()) => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  await act(async () => {
    fireEvent.change(input, { target: { files: [file] } });
  });
  return file;
};

describe("safeReceiptSrc", () => {
  it("keeps object URLs, our own routes and signed https URLs", () => {
    expect(safeReceiptSrc("blob:http://localhost:3000/abc")).toBe("blob:http://localhost:3000/abc");
    expect(safeReceiptSrc("/api/receipts/r1?v=2")).toBe("/api/receipts/r1?v=2");
    expect(safeReceiptSrc("https://storage.example/r1.jpg?sig=x")).toBe("https://storage.example/r1.jpg?sig=x");
  });

  it("refuses everything else", () => {
    for (const src of ["javascript:alert(1)", "data:image/png;base64,AAAA", "http://plain.example/r.jpg", "//evil.example/r.jpg", "/.//evil.example/r.jpg", "", undefined]) {
      expect(safeReceiptSrc(src)).toBeNull();
    }
  });
});

describe("ReceiptField", () => {
  it("is one plain image input, so the phone offers camera or gallery", () => {
    render(<ReceiptField need="pool" onPick={vi.fn()} onRemove={vi.fn()} />);
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.accept).toBe("image/*");
    expect(input.hasAttribute("capture")).toBe(false);
    expect(screen.getByRole("group", { name: "รูปใบเสร็จ" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /แนบรูปใบเสร็จ/ })).toBeTruthy();
    expect(screen.getByText(/รายจ่ายกองกลางต้องมีรูปใบเสร็จถึงจะครบ/)).toBeTruthy();
  });

  it("says a Side expense doesn't need one", () => {
    render(<ReceiptField need="side" onPick={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.getByRole("group", { name: "รูปใบเสร็จ (ไม่ใส่ก็ได้)" })).toBeTruthy();
    expect(screen.queryByText(/ต้องมีรูปใบเสร็จ/)).toBeNull();
  });

  it("hands the picked file over and shows it from an object URL, revoked on removal", async () => {
    const create = vi.fn(() => "blob:http://localhost/one");
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const onPick = vi.fn();
    const onRemove = vi.fn();
    render(<ReceiptField need="pool" onPick={onPick} onRemove={onRemove} />);

    const file = await pick();
    expect(onPick).toHaveBeenCalledWith(file);
    expect(create).toHaveBeenCalledWith(file);
    expect(screen.getByRole("status").textContent).toContain("แนบรูปแล้ว");
    expect(document.querySelector("img")?.getAttribute("src")).toBe("blob:http://localhost/one");

    fireEvent.click(screen.getByRole("button", { name: "เอารูปออก" }));
    expect(onRemove).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith("blob:http://localhost/one");
    expect(screen.getByRole("button", { name: /แนบรูปใบเสร็จ/ })).toBeTruthy();
  });

  it("offers no เอารูปออก without onRemove: an attached Receipt can only be replaced", () => {
    render(<ReceiptField need="pool" src="/api/receipts/r1" onPick={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toContain("แนบรูปแล้ว");
    expect(screen.getByRole("button", { name: "เปลี่ยนรูป" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "เอารูปออก" })).toBeNull();
  });

  it("revokes the object URL when the field goes", async () => {
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: () => "blob:http://localhost/two", revokeObjectURL: revoke });
    const { unmount } = render(<ReceiptField need="pool" onPick={vi.fn()} onRemove={vi.fn()} />);
    await pick();
    unmount();
    expect(revoke).toHaveBeenCalledWith("blob:http://localhost/two");
  });

  it("says it is uploading, and keeps เปลี่ยนรูป inert meanwhile", () => {
    render(<ReceiptField need="pool" src="/api/receipts/r1" status="uploading" onPick={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toContain("กำลังอัปโหลดรูป…");
    expect(screen.getByRole("button", { name: "เปลี่ยนรูป" }).getAttribute("aria-disabled")).toBe("true");
  });

  it("offers the same file again after a failed upload", async () => {
    Object.assign(URL, { createObjectURL: () => "blob:http://localhost/three", revokeObjectURL: vi.fn() });
    const onRetry = vi.fn();
    const { rerender } = render(<ReceiptField need="pool" onPick={vi.fn()} onRetry={onRetry} onRemove={vi.fn()} />);
    const file = await pick();
    rerender(<ReceiptField need="pool" status="failed" onPick={vi.fn()} onRetry={onRetry} onRemove={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toContain("อัปโหลดรูปไม่สำเร็จ");
    fireEvent.click(screen.getByRole("button", { name: "ลองอีกครั้ง" }));
    expect(onRetry).toHaveBeenCalledWith(file);
  });

  it("shows the server's message for the photo, tied to the button", () => {
    render(<ReceiptField need="pool" error={receiptIssue("too_big", getStrings().receipts.field.issues)} onPick={vi.fn()} onRemove={vi.fn()} />);
    const message = screen.getByText(/รูปใหญ่เกินไป/);
    const describedBy = screen.getByRole("button", { name: /แนบรูปใบเสร็จ/ }).getAttribute("aria-describedby") ?? "";
    expect(describedBy.split(" ")).toContain(message.id);
    expect(receiptIssue("whatever", getStrings().receipts.field.issues)).toBe("ใช้รูปนี้ไม่ได้ ลองรูปอื่น");
  });
});

describe("ReceiptThumb and ReceiptViewer", () => {
  it("opens the Receipt full screen and closes it with the round X", async () => {
    render(<ReceiptThumb src="/api/receipts/r1" alt="รูปใบเสร็จของ ข้าวเย็น" />);
    fireEvent.click(screen.getByRole("button", { name: "ดูรูปใบเสร็จเต็มจอ" }));
    const dialog = await screen.findByRole("dialog", { name: "รูปใบเสร็จ" });
    expect(dialog.querySelector("img")?.getAttribute("alt")).toBe("รูปใบเสร็จของ ข้าวเย็น");
    fireEvent.click(screen.getByRole("button", { name: "ปิดรูปใบเสร็จ" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says so in words when the image does not load", async () => {
    render(<ReceiptThumb src="/api/receipts/gone" alt="รูปใบเสร็จของ ข้าวเย็น" />);
    fireEvent.click(screen.getByRole("button", { name: "ดูรูปใบเสร็จเต็มจอ" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.error(dialog.querySelector("img")!);
    expect(screen.getByText("โหลดรูปไม่ได้")).toBeTruthy();
  });

  it("loads the same photo again in place from the failed state, without reloading the page (SUC-76)", async () => {
    render(<ReceiptThumb src="/api/receipts/slow" alt="รูปใบเสร็จของ ข้าวเย็น" />);
    fireEvent.click(screen.getByRole("button", { name: "ดูรูปใบเสร็จเต็มจอ" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.error(dialog.querySelector("img")!);
    expect(screen.getByRole("alert").textContent).toContain("รูปใบเสร็จยังเก็บไว้ครบ");
    const retry = screen.getByRole("button", { name: "โหลดรูปอีกครั้ง" });
    expect(document.activeElement).toBe(retry);
    fireEvent.click(retry);
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe("/api/receipts/slow");
    expect(screen.queryByText("โหลดรูปไม่ได้")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it("shows no image for a src it does not trust", async () => {
    render(<ReceiptThumb src="javascript:alert(1)" alt="x" />);
    expect(document.querySelector("img")).toBeNull();
  });
});

describe("the incomplete mark and the waiver line", () => {
  it("marks a missing Receipt in words", () => {
    render(<ReceiptMissingPill />);
    expect(screen.getByText("ขาดใบเสร็จ")).toBeTruthy();
  });

  it("puts the mark after a row title only when missing", () => {
    const { rerender } = render(<ReceiptMarkedTitle missing>ข้าวเย็น</ReceiptMarkedTitle>);
    expect(screen.getByText("ขาดใบเสร็จ")).toBeTruthy();
    rerender(<ReceiptMarkedTitle missing={false}>ข้าวเย็น</ReceiptMarkedTitle>);
    expect(screen.queryByText("ขาดใบเสร็จ")).toBeNull();
  });

  it("lays the title and the mark out as inline text, never as flex items (SUC-63, SUC-83)", () => {
    const { container } = render(<ReceiptMarkedTitle missing>test</ReceiptMarkedTitle>);
    const title = screen.getByText("test");
    const pill = screen.getByText("ขาดใบเสร็จ");
    expect(title.hasAttribute("data-receipt-title")).toBe(true);
    // Siblings straight in the row's title, with no wrapper that could make them flex items.
    expect(title.parentElement).toBe(container);
    expect(pill.parentElement).toBe(container);
    // One real space between them: the only place the line may break before the pill.
    expect(title.nextSibling?.nodeType).toBe(Node.TEXT_NODE);
    expect(title.nextSibling?.textContent).toBe(" ");
    expect(title.nextSibling?.nextSibling).toBe(pill);
    // The pill is one inline box, never wider than the title column: its words wrap inside it there.
    expect(pill.className).toContain("inline-flex");
    expect(pill.className).toContain("max-w-full");
    expect(pill.className).toContain("whitespace-normal");
    expect(pill.className).not.toContain("whitespace-nowrap");
  });

  it("names who waived it, for every Member", () => {
    render(<ReceiptWaivedLine by={{ memberId: "m1", displayName: "ต้น" }} at="2027-04-12T06:05:00Z" />);
    expect(screen.getByText("ไม่มีใบเสร็จ · ต้น ยกเว้นให้")).toBeTruthy();
    expect(screen.getByText("ยกเว้นเมื่อ 12 เม.ย. 13:05 น.")).toBeTruthy();
  });
});

describe("ExpenseReceipt (S13)", () => {
  it("shows a Member the mark and what completes it, with no actions", () => {
    render(<ExpenseReceipt receipt={{ kind: "missing" }} expenseTitle="ข้าวเย็น" />);
    expect(screen.getByRole("heading", { name: "ใบเสร็จ" })).toBeTruthy();
    expect(screen.getByText("ขาดใบเสร็จ")).toBeTruthy();
    expect(screen.getByText("รายการนี้ยังไม่ครบ")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("gives the Trip creator or Money holder attach and waive", () => {
    render(
      <ExpenseReceipt
        receipt={{ kind: "missing" }}
        expenseTitle="ข้าวเย็น"
        attachHref="/edit"
        waive={{ href: "?waive=1", openerId: "waive-link" }}
      />,
    );
    expect(screen.getByRole("link", { name: "แนบรูปใบเสร็จ" }).getAttribute("href")).toBe("/edit");
    expect(screen.getByRole("link", { name: "ยกเว้นใบเสร็จ" }).id).toBe("waive-link");
  });

  it("shows the waiver to everyone, and the undo only when passed", () => {
    const waived = { kind: "waived" as const, by: { memberId: "m6", displayName: "แพร" }, at: "2027-04-12T06:05:00Z" };
    const { rerender } = render(<ExpenseReceipt receipt={waived} expenseTitle="ข้าวเย็น" />);
    expect(screen.getByText("ไม่มีใบเสร็จ · แพร ยกเว้นให้")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ยกเลิกการยกเว้น" })).toBeNull();
    expect(screen.queryByText("ขาดใบเสร็จ")).toBeNull();
    rerender(<ExpenseReceipt receipt={waived} expenseTitle="ข้าวเย็น" undo={{ tripId: "t1", expenseId: "e1", action: vi.fn() }} />);
    expect(screen.getByRole("button", { name: "ยกเลิกการยกเว้น" })).toBeTruthy();
  });

  it("never marks a Side expense", () => {
    render(<ExpenseReceipt receipt={{ kind: "notNeeded" }} expenseTitle="ค่ารถ" />);
    expect(screen.getByText("รายการนี้ไม่ต้องมีใบเสร็จ")).toBeTruthy();
    expect(screen.queryByText("ขาดใบเสร็จ")).toBeNull();
  });

  it("opens an attached Receipt from its thumbnail", () => {
    render(<ExpenseReceipt receipt={{ kind: "attached", src: "/api/receipts/r1" }} expenseTitle="ข้าวเย็น" />);
    expect(screen.getByRole("button", { name: "ดูรูปใบเสร็จเต็มจอ" })).toBeTruthy();
  });
});

describe("WaiveReceiptSheet", () => {
  const expense = { expenseId: "e1", title: "ข้าวเย็นวันแรก", satang: 77_500 };
  const viewer = { memberId: "m1", displayName: "ต้น", isViewer: true };
  const renderSheet = (action: ExpenseFormAction) =>
    render(<WaiveReceiptSheet tripId="t1" expense={expense} viewer={viewer} action={action} closeHref="/trips/t1/expenses/e1" />);

  it("previews the exact line everyone will see, without (ฉัน)", () => {
    renderSheet(vi.fn());
    expect(screen.getByRole("dialog", { name: "ยกเว้นใบเสร็จรายการนี้?" })).toBeTruthy();
    expect(screen.getByText("ไม่มีใบเสร็จ · ต้น ยกเว้นให้")).toBeTruthy();
    // SUC-21 has no undo: the sheet says so before it happens, and that a Receipt can still come later.
    expect(screen.getByText("ยกเลิกการยกเว้นไม่ได้ แต่ยังแนบรูปใบเสร็จทีหลังได้")).toBeTruthy();
  });

  it("posts tripId and expenseId, then closes", async () => {
    const action = vi.fn<ExpenseFormAction>(async () => ({ ok: true, data: undefined }));
    renderSheet(action);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ยกเว้นใบเสร็จ" }));
    });
    await waitFor(() => expect(action).toHaveBeenCalled());
    const formData = action.mock.calls[0]![1];
    expect(formData.get("tripId")).toBe("t1");
    expect(formData.get("expenseId")).toBe("e1");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/trips/t1/expenses/e1", { scroll: false }));
  });

  it.each([
    [{ ok: false, error: "forbidden" } satisfies ExpenseActionResult, "เฉพาะคนสร้างทริปหรือคนถือเงินยกเว้นใบเสร็จได้"],
    [{ ok: false, error: "closed" } satisfies ExpenseActionResult, "ทริปนี้ปิดแล้ว เพิ่ม แก้ไข หรือลบรายการเงินไม่ได้"],
    [{ ok: false, error: "invalid", issues: [{ path: "receipt", code: "attached" }] } satisfies ExpenseActionResult, "รายการนี้มีรูปใบเสร็จแล้ว ไม่ต้องยกเว้น"],
  ])("says why it can't, and only offers to close (%o)", async (result, message) => {
    renderSheet(async () => result);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ยกเว้นใบเสร็จ" }));
    });
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ยกเว้นใบเสร็จ" })).toBeNull();
    expect(screen.getByRole("link", { name: "ปิด" })).toBeTruthy();
  });

  it("keeps the confirm after a failure, to try again", async () => {
    renderSheet(async () => ({ ok: false, error: "failed" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ยกเว้นใบเสร็จ" }));
    });
    expect(await screen.findByText("ยกเว้นไม่สำเร็จ ลองอีกครั้ง")).toBeTruthy();
    expect(screen.getByRole("button", { name: "ยกเว้นใบเสร็จ" })).toBeTruthy();
  });
});

describe("UndoReceiptWaiver", () => {
  it("posts tripId and expenseId, and says when it failed", async () => {
    const action = vi.fn<ExpenseFormAction>(async () => ({ ok: false, error: "failed" }));
    render(<UndoReceiptWaiver tripId="t1" expenseId="e1" action={action} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ยกเลิกการยกเว้น" }));
    });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("ยกเลิกไม่สำเร็จ ลองอีกครั้ง");
    const formData = action.mock.calls[0]![1];
    expect(formData.get("tripId")).toBe("t1");
    expect(formData.get("expenseId")).toBe("e1");
  });
});
