// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FormAction } from "../../collections/_components/types";
import { ArchivedBanner } from "../../../_components/archived-banner";
import { TripDeletedScreen } from "../../../_components/trip-deleted-screen";
import { ArchiveTripSheet } from "./archive-trip-sheet";
import { DeleteTripSheet, sameTripName, type DeleteTripSheetProps } from "./delete-trip-sheet";
import { TripLifecycleSection } from "./trip-lifecycle-section";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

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

const noop = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));

describe("TripLifecycleSection", () => {
  it("offers เก็บทริป and ลบทริป, each opening its sheet", () => {
    render(<TripLifecycleSection tripId="t1" archived={false} archiveHref="?archive=1" deleteHref="?delete=1" unarchiveAction={noop} />);
    expect(screen.getByRole("heading", { name: "เก็บหรือลบทริป" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "เก็บทริป" }).getAttribute("href")).toBe("?archive=1");
    expect(screen.getByRole("link", { name: "ลบทริป" }).getAttribute("href")).toBe("?delete=1");
    expect(screen.queryByRole("button", { name: "เอาทริปกลับมา" })).toBeNull();
  });

  it("swaps เก็บทริป for เอาทริปกลับมา while archived", () => {
    render(<TripLifecycleSection tripId="t1" archived archiveHref="?archive=1" deleteHref="?delete=1" unarchiveAction={noop} />);
    expect(screen.queryByRole("link", { name: "เก็บทริป" })).toBeNull();
    expect(screen.getByRole("button", { name: "เอาทริปกลับมา" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ลบทริป" })).toBeTruthy();
  });

  it("keeps the destructive style for the confirm sheet", () => {
    render(<TripLifecycleSection tripId="t1" archived={false} archiveHref="?archive=1" deleteHref="?delete=1" unarchiveAction={noop} />);
    expect(screen.getByRole("link", { name: "ลบทริป" }).className).not.toContain("bg-tomato");
  });
});

describe("ArchiveTripSheet", () => {
  it("says it can be undone and that the bot goes quiet, with nothing to type", () => {
    render(<ArchiveTripSheet tripId="t1" action={noop} closeHref="/trips/t1/settings" />);
    expect(screen.getByRole("heading", { name: "เก็บทริปนี้?" })).toBeTruthy();
    expect(screen.getByText("บอทจะหยุดเตือนและไม่รับสลิปของทริปนี้")).toBeTruthy();
    expect(screen.getByText("เอาทริปกลับมาได้ทุกเมื่อ ทุกอย่างจะอยู่เหมือนเดิม")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    const confirm = screen.getByRole("button", { name: "เก็บทริป" });
    expect(confirm.className).not.toContain("bg-tomato");
    expect(screen.getByRole("link", { name: "ยกเลิก" }).getAttribute("href")).toBe("/trips/t1/settings");
  });

  it("says only the Trip creator can, and drops the confirm", async () => {
    render(<ArchiveTripSheet tripId="t1" action={async () => ({ ok: false, error: "forbidden" })} closeHref="/s" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "เก็บทริป" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("เฉพาะคนสร้างทริปทำได้");
    expect(screen.queryByRole("button", { name: "เก็บทริป" })).toBeNull();
  });
});

const base: DeleteTripSheetProps = {
  tripId: "t1",
  tripName: "เชียงใหม่ ปีใหม่",
  memberCount: 6,
  poolSatang: 1_250_000,
  hasOpenBalance: true,
  hasMoney: true,
  archiveHref: "/trips/t1/settings?archive=1",
  action: noop,
  closeHref: "/trips/t1/settings",
};

const typeName = (value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: "พิมพ์ชื่อทริป “เชียงใหม่ ปีใหม่” เพื่อยืนยัน" }), { target: { value } });

describe("DeleteTripSheet", () => {
  it("shows the real numbers, never one Member's Balance", () => {
    render(<DeleteTripSheet {...base} />);
    expect(screen.getByText("สมาชิก 6 คนจะออกจากทริปนี้ (บัญชีของทุกคนยังอยู่)")).toBeTruthy();
    expect(screen.getByText("บันทึกกองกลางทั้งหมด ตอนนี้มี ฿12,500")).toBeTruthy();
    expect(screen.getByText(/ยังมีคนที่ยอดไม่เป็น ฿0/)).toBeTruthy();
  });

  it("SUC-113: on a no-pool Trip, names what was logged and nothing of the pool", () => {
    render(<DeleteTripSheet {...base} noPoolSpentSatang={804_000} />);
    expect(screen.getByText("รายจ่ายที่จดไว้ ฿8,040")).toBeTruthy();
    expect(screen.getByText("การโอนคืนกัน และประวัติการแก้ไข")).toBeTruthy();
    expect(screen.queryByText(/กองกลาง|รอบเก็บเงิน/)).toBeNull();
  });

  it("says every Balance is even when none is open", () => {
    render(<DeleteTripSheet {...base} hasOpenBalance={false} />);
    expect(screen.getByText("ยอดของทุกคนเป็น ฿0 แล้ว")).toBeTruthy();
  });

  it("offers Archive first when money is recorded, and not otherwise", () => {
    render(<DeleteTripSheet {...base} />);
    expect(screen.getByRole("link", { name: "เก็บทริปแทน" }).getAttribute("href")).toBe(base.archiveHref);
    cleanup();
    render(<DeleteTripSheet {...base} hasMoney={false} poolSatang={0} hasOpenBalance={false} />);
    expect(screen.queryByRole("link", { name: "เก็บทริปแทน" })).toBeNull();
  });

  it("wakes the danger button only once the Trip's name is typed", () => {
    render(<DeleteTripSheet {...base} />);
    const remove = screen.getByRole("button", { name: "ลบทริปถาวร" });
    expect(remove.className).toContain("bg-tomato");
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    typeName("เชียงใหม่");
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    typeName("  เชียงใหม่ ปีใหม่ ");
    expect(remove.getAttribute("aria-disabled")).toBeNull();
  });

  it("does not submit before the name matches, even with Enter", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
    render(<DeleteTripSheet {...base} action={action} />);
    typeName("ผิด");
    await act(async () => {
      fireEvent.submit(screen.getByRole("textbox").closest("form")!);
    });
    expect(action).not.toHaveBeenCalled();
  });

  it("sends the typed name, and shows the server's mismatch on the field", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: false, error: "invalid", issues: [{ path: "name", code: "mismatch" }] }));
    render(<DeleteTripSheet {...base} action={action} />);
    typeName("เชียงใหม่ ปีใหม่");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ลบทริปถาวร" }));
    });
    expect(action).toHaveBeenCalledOnce();
    const sent = action.mock.calls[0]?.[1] as FormData;
    expect(sent.get("name")).toBe("เชียงใหม่ ปีใหม่");
    expect(sent.get("tripId")).toBe("t1");
  });

  it("says the delete failed and keeps the sheet", async () => {
    render(<DeleteTripSheet {...base} action={async () => ({ ok: false, error: "failed" })} />);
    typeName("เชียงใหม่ ปีใหม่");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ลบทริปถาวร" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("ลบไม่สำเร็จ ลองอีกครั้ง");
  });

  it("compares names trimmed and in NFC", () => {
    // ำ (U+0E33) and its decomposed form ํา do not compose under NFC, so they stay different.
    expect(sameTripName(" ทริป ", "ทริป")).toBe(true);
    expect(sameTripName("Café", "Café")).toBe(true);
    expect(sameTripName("ทริป1", "ทริป")).toBe(false);
  });
});

describe("ArchivedBanner", () => {
  it("tells a Member the Trip is read-only, with no action", () => {
    render(<ArchivedBanner tripId="t1" isCreator={false} />);
    expect(screen.getByText("ทริปนี้ถูกเก็บไว้")).toBeTruthy();
    expect(screen.getByText("คนสร้างทริปเก็บทริปนี้ไว้ ดูได้อย่างเดียว")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("gives the Trip creator the way back", () => {
    render(<ArchivedBanner tripId="t1" isCreator unarchiveAction={noop} />);
    expect(screen.getByRole("button", { name: "เอาทริปกลับมา" })).toBeTruthy();
  });
});

describe("TripDeletedScreen", () => {
  it("says the Trip is gone and leads to My Trips", () => {
    render(<TripDeletedScreen />);
    expect(screen.getByRole("heading", { level: 1, name: "ทริปนี้ไม่มีแล้ว" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ไปที่ทริปของฉัน" }).getAttribute("href")).toBe("/");
  });
});
