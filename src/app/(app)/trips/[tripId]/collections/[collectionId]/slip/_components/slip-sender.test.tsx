// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import { formatThaiDate } from "@/domain/thai-date";
import { SlipSender, type SlipSenderProps } from "./slip-sender";
import type { SlipAction, SlipOutcome } from "./types";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));

const prepare = vi.fn(async (file: File) => new File([file], "slip.jpg", { type: "image/jpeg" }));
vi.mock("@/lib/slip-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/slip-image")>()),
  prepareSlipImage: (file: File) => prepare(file),
}));

beforeAll(() => {
  URL.createObjectURL ??= () => "blob:preview";
  URL.revokeObjectURL ??= () => {};
});
beforeEach(() => {
  refresh.mockClear();
  prepare.mockClear();
});
afterEach(cleanup);

const context: Omit<SlipSenderProps, "action"> = {
  collectionNumber: 1,
  satang: 1_000_000,
  holder: { displayName: "แพร" },
  today: "2027-01-15",
  tripHref: "/trips/t1",
  payHref: "/trips/t1/collections/c1/pay",
};

const returns = (result: ActionResult<SlipOutcome>) => vi.fn<SlipAction>(async () => result);
const sent = returns({ ok: true, data: { outcome: "sent", sentAt: "2027-01-15T07:32:00Z" } });

function setup(action: SlipAction, extra: Partial<SlipSenderProps> = {}) {
  const view = render(<SlipSender {...context} {...extra} action={action} />);
  const [gallery, camera] = Array.from(view.container.querySelectorAll<HTMLInputElement>('input[type="file"]'));
  return { ...view, gallery: gallery!, camera: camera! };
}

/** Lets the action's promise chain (prepare, then action) settle and React render the result. */
async function settle() {
  for (let i = 0; i < 3; i++) await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
}

async function pick(input: HTMLInputElement, file = new File(["slip"], "IMG_0001.HEIC", { type: "image/heic" })) {
  await act(async () => {
    fireEvent.change(input, { target: { files: [file] } });
  });
  await settle();
  return file;
}

describe("SlipSender pick (S09 upload)", () => {
  it("shows the amount, who it goes to, and two ways to pick", () => {
    const { gallery, camera } = setup(sent);
    expect(screen.getByRole("heading", { level: 2, name: "ส่งสลิปที่โอนแล้ว" })).toBeTruthy();
    expect(screen.getByText("โอนให้แพร (คนถือเงิน)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "เลือกรูปจากคลังรูปภาพ" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ถ่ายรูปสลิป" })).toBeTruthy();
    expect(screen.getByText("รูปสลิปเห็นได้แค่คุณกับคนถือเงิน")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ยังไม่ได้โอน ดู QR" }).getAttribute("href")).toBe(context.payHref);
    expect(gallery.accept).toBe("image/*");
    expect(gallery.hasAttribute("capture")).toBe(false);
    expect(camera.getAttribute("capture")).toBe("environment");
  });

  it("each button opens its own file input", () => {
    const { gallery, camera } = setup(sent);
    const g = vi.spyOn(gallery, "click");
    const c = vi.spyOn(camera, "click");
    fireEvent.click(screen.getByRole("button", { name: "เลือกรูปจากคลังรูปภาพ" }));
    fireEvent.click(screen.getByRole("button", { name: "ถ่ายรูปสลิป" }));
    expect(g).toHaveBeenCalledOnce();
    expect(c).toHaveBeenCalledOnce();
  });

  it("shows the last rejection's reason after ส่งสลิปใหม่", () => {
    setup(sent, { previousRejection: { reason: "โอนผิดบัญชี" } });
    expect(screen.getByText("ครั้งก่อนสลิปไม่ผ่าน · เหตุผลจากแพร")).toBeTruthy();
    expect(screen.getByText("“โอนผิดบัญชี”")).toBeTruthy();
  });
});

describe("SlipSender sending", () => {
  it("prepares the picked file and sends it with intent=send, no IDs", async () => {
    const action = sent;
    const { gallery } = setup(action);
    const file = await pick(gallery);
    expect(prepare).toHaveBeenCalledWith(file);
    const formData = action.mock.calls[0]![1];
    expect(formData.get("intent")).toBe("send");
    expect((formData.get("slip") as File).name).toBe("slip.jpg");
    expect([...formData.keys()].sort()).toEqual(["intent", "slip"]);
  });

  it("shows the sending state with the picked Slip while the action runs", async () => {
    // Settle it at the end: React holds later transitions until an open async action finishes.
    let finish: (result: ActionResult<SlipOutcome>) => void = () => {};
    const action = vi.fn<SlipAction>(() => new Promise((resolve) => (finish = resolve)));
    const { camera } = setup(action);
    await pick(camera);
    expect(screen.getByRole("heading", { level: 2, name: "กำลังส่งสลิป" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "สลิปที่เลือก" })).toBeTruthy();
    finish({ ok: true, data: { outcome: "sent", sentAt: "2027-01-15T07:32:00Z" } });
    await settle();
  });

  it("refuses an original over 20 MB without sending it", async () => {
    const action = sent;
    const { gallery } = setup(action);
    const big = new File(["x"], "big.jpg", { type: "image/jpeg" });
    Object.defineProperty(big, "size", { value: 20 * 1024 * 1024 + 1 });
    await pick(gallery, big);
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("รูปใหญ่เกินไป ลองแคปหน้าจอสลิปแทน");
  });

  it("a file the browser cannot read as an image is not_image", async () => {
    prepare.mockRejectedValueOnce(new Error("decode"));
    const action = sent;
    const { gallery } = setup(action);
    await pick(gallery);
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("เปิดไฟล์นี้เป็นรูปไม่ได้ เลือกรูปสลิปอีกครั้ง");
  });
});

describe("SlipSender outcomes", () => {
  it("sent → S10 sent, focused", async () => {
    const { gallery } = setup(sent);
    await pick(gallery);
    const heading = screen.getByRole("heading", { level: 2, name: "ส่งสลิปให้แพรแล้ว" });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByText("14:32 น.")).toBeTruthy();
    expect(screen.queryByText(/อ่าน QR ในสลิปไม่ได้/)).toBeNull();
  });

  it("unreadable → back to the picker, with the camera as well as the gallery", async () => {
    const { gallery } = setup(returns({ ok: true, data: { outcome: "unreadable", slipId: "s9" } }));
    await pick(gallery);
    fireEvent.click(screen.getByRole("button", { name: "เลือกรูปใหม่" }));
    const heading = screen.getByRole("heading", { level: 2, name: "ส่งสลิปที่โอนแล้ว" });
    await settle();
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole("button", { name: "เลือกรูปจากคลังรูปภาพ" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ถ่ายรูปสลิป" })).toBeTruthy();
  });

  it("used → back to the picker for another Slip", async () => {
    const { gallery } = setup(returns({ ok: true, data: { outcome: "used" } }));
    await pick(gallery);
    fireEvent.click(screen.getByRole("button", { name: "เลือกสลิปอื่น" }));
    expect(screen.getByRole("button", { name: "ถ่ายรูปสลิป" })).toBeTruthy();
  });

  it("sent drops ?new=1 from the URL, so coming back later shows the Slip's state", async () => {
    window.history.replaceState(null, "", "/trips/t1/collections/c1/slip?new=1");
    const { gallery } = setup(sent);
    await pick(gallery);
    expect(window.location.pathname + window.location.search).toBe("/trips/t1/collections/c1/slip");
  });

  it("unreadable → send anyway with the slipId", async () => {
    const action = vi
      .fn<SlipAction>()
      .mockResolvedValueOnce({ ok: true, data: { outcome: "unreadable", slipId: "s9" } })
      .mockResolvedValueOnce({ ok: true, data: { outcome: "sent", sentAt: "2027-01-15T07:40:00Z" } });
    const { gallery } = setup(action);
    await pick(gallery);
    expect(screen.getByRole("heading", { level: 2, name: "อ่าน QR ในสลิปไม่ได้" })).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ส่งให้แพรดูเอง" }));
    });
    await settle();
    const formData = action.mock.calls[1]![1];
    expect(formData.get("intent")).toBe("send_unreadable");
    expect(formData.get("slipId")).toBe("s9");
    expect(formData.get("slip")).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "ส่งสลิปให้แพรแล้ว" })).toBeTruthy();
    expect(screen.getByText(/แพรจะเห็นว่าสลิปนี้ยังเช็กไม่ได้/)).toBeTruthy();
  });

  it("used in this Trip says when; used elsewhere names nothing", async () => {
    const here = setup(returns({ ok: true, data: { outcome: "used", usedOn: "2027-01-03" } }));
    await pick(here.gallery);
    expect(screen.getByText(`สลิปนี้เคยส่งเข้าทริปนี้เมื่อ ${formatThaiDate("2027-01-03")} ใช้ซ้ำไม่ได้`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "เลือกสลิปอื่น" })).toBeTruthy();
    here.unmount();

    const elsewhere = setup(returns({ ok: true, data: { outcome: "used" } }));
    await pick(elsewhere.gallery);
    expect(screen.getByText("สลิปนี้เคยใช้จ่ายไปแล้ว ใช้ซ้ำไม่ได้")).toBeTruthy();
  });

  it("already_waiting shows the message and refreshes the page", async () => {
    const { gallery } = setup(returns({ ok: false, error: "invalid", issues: [{ path: "slip", code: "already_waiting" }] }));
    await pick(gallery);
    expect(screen.getByRole("alert").textContent).toBe("มีสลิปรอคนถือเงินตรวจอยู่แล้ว");
    expect(refresh).toHaveBeenCalled();
  });

  it("an expired slipId sends the Member back to pick", async () => {
    const action = vi
      .fn<SlipAction>()
      .mockResolvedValueOnce({ ok: true, data: { outcome: "unreadable", slipId: "s9" } })
      .mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "slipId", code: "invalid" }] });
    const { gallery } = setup(action);
    await pick(gallery);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ส่งให้แพรดูเอง" }));
    });
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("รูปนี้หมดเวลาแล้ว เลือกรูปสลิปใหม่อีกครั้ง");
    expect(screen.getByRole("button", { name: "เลือกรูปจากคลังรูปภาพ" })).toBeTruthy();
  });

  it("a thrown action becomes failed, and retry sends the same file again", async () => {
    const action = vi
      .fn<SlipAction>()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ ok: true, data: { outcome: "sent", sentAt: "2027-01-15T07:32:00Z" } });
    const { gallery } = setup(action);
    const file = await pick(gallery);
    expect(screen.getByRole("alert").textContent).toContain("ส่งสลิปไม่สำเร็จ");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ลองอีกครั้ง" }));
    });
    await settle();
    expect(prepare).toHaveBeenLastCalledWith(file);
    expect(action).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("heading", { level: 2, name: "ส่งสลิปให้แพรแล้ว" })).toBeTruthy();
  });

  it("forbidden shows one line and no retry", async () => {
    const { gallery } = setup(returns({ ok: false, error: "forbidden" }));
    await pick(gallery);
    expect(screen.getByRole("alert").textContent).toContain("ส่งสลิปไม่สำเร็จ");
    expect(screen.queryByRole("button", { name: "ลองอีกครั้ง" })).toBeNull();
  });
});
