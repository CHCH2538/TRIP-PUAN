// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FormAction } from "../../collections/_components/types";
import { DeleteItinerarySheet } from "./delete-itinerary-sheet";
import { ItineraryItemSheet } from "./itinerary-item-sheet";
import { ItineraryList, type ItineraryListProps } from "./itinerary-list";
import type { ItineraryEntry } from "./itinerary-order";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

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

const ok = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));

const ITEMS: ItineraryEntry[] = [
  { itemId: "u1", date: "2028-01-15", title: "ตลาดเย็น", note: "พกเงินสด", mapUrl: "https://example.com/map" },
  { itemId: "t1", date: "2028-01-15", time: "14:00", title: "เช็กอิน" },
  { itemId: "u2", date: "2028-01-15", title: "ร้านของหวาน", mapUrl: "javascript:alert(1)" },
  { itemId: "t2", date: "2028-01-17", time: "09:00", title: "อาหารเช้าที่โรงแรม" },
];

const listProps = (over: Partial<ItineraryListProps> = {}): ItineraryListProps => ({
  tripId: "t1",
  startDate: "2028-01-15",
  endDate: "2028-01-17",
  today: "2028-01-17",
  items: ITEMS,
  canEdit: false,
  basePath: "/trips/t1/itinerary",
  ...over,
});

describe("ItineraryList", () => {
  it("shows every Trip day in order, today marked in words, timed items first", () => {
    render(<ItineraryList {...listProps()} />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["วันที่ 1 · ส. 15 ม.ค.", "วันที่ 2 · อา. 16 ม.ค.", "วันที่ 3 · จ. 17 ม.ค. วันนี้"]);
    const day1 = screen.getByRole("region", { name: "วันที่ 1 · ส. 15 ม.ค." });
    expect(within(day1).getAllByRole("listitem").map((li) => li.querySelector("p")?.textContent)).toEqual(["เช็กอิน", "ตลาดเย็น", "ร้านของหวาน"]);
    expect(screen.getByText("ยังไม่มีแผน")).toBeTruthy();
    expect(screen.getAllByText("ไม่ระบุเวลา")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "ไปที่วันนี้" }).getAttribute("href")).toBe("#day-2028-01-17");
  });

  it("Members read only: no add, edit or reorder; map links leave the app, http(s) only", () => {
    render(<ItineraryList {...listProps()} />);
    expect(screen.queryByRole("link", { name: /เพิ่ม|แก้ไข/ })).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    const maps = screen.getAllByRole("link", { name: /เปิดแผนที่/ });
    expect(maps).toHaveLength(1);
    expect(maps[0]!.getAttribute("href")).toBe("https://example.com/map?openExternalBrowser=1");
    expect(maps[0]!.getAttribute("target")).toBe("_blank");
    expect(maps[0]!.getAttribute("rel")).toBe("noopener noreferrer");
    expect(maps[0]!.getAttribute("aria-label")).toBe("เปิดแผนที่ของ ตลาดเย็น นอกแอป");
  });

  it("gives the Trip creator add (screen and per day) and an edit link per item", () => {
    render(<ItineraryList {...listProps({ canEdit: true, moveAction: ok })} />);
    expect(screen.getByRole("link", { name: "เพิ่มกำหนดการ" }).getAttribute("href")).toBe("/trips/t1/itinerary?item=new");
    expect(screen.getByRole("link", { name: "เพิ่มกำหนดการในวันที่ 2 · อา. 16 ม.ค." }).getAttribute("href")).toBe("/trips/t1/itinerary?item=new&date=2028-01-16");
    const edit = screen.getByRole("link", { name: "แก้ไข เช็กอิน" });
    expect(edit.getAttribute("href")).toBe("/trips/t1/itinerary?item=t1");
    expect(edit.id).toBe("itinerary-edit-t1");
  });

  it("reorders untimed items with arrows, posts the move, and says where it went", async () => {
    const move = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
    render(<ItineraryList {...listProps({ canEdit: true, moveAction: move })} />);
    const toggle = screen.getByRole("button", { name: "จัดลำดับ" });
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    // Only the two untimed items on day 1 can swap; timed ones get no arrows.
    expect(screen.getAllByRole("button", { name: /^ย้าย/ })).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "ย้าย เช็กอิน ขึ้น" })).toBeNull();
    expect(screen.getByRole("button", { name: "ย้าย ตลาดเย็น ขึ้น" }).getAttribute("aria-disabled")).toBe("true");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ย้าย ตลาดเย็น ลง" }));
    });
    const data = move.mock.calls[0]![1];
    expect([data.get("tripId"), data.get("itemId"), data.get("direction")]).toEqual(["t1", "u1", "down"]);
    expect(screen.getByRole("status").textContent).toContain("ลำดับที่");
  });

  it("says when a move failed", async () => {
    render(<ItineraryList {...listProps({ canEdit: true, moveAction: async () => ({ ok: false, error: "failed" }) })} />);
    fireEvent.click(screen.getByRole("button", { name: "จัดลำดับ" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ย้าย ร้านของหวาน ขึ้น" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("ย้ายไม่สำเร็จ ลองอีกครั้ง");
  });

  it("has no reorder toggle when nothing can swap", () => {
    render(<ItineraryList {...listProps({ canEdit: true, moveAction: ok, items: ITEMS.slice(1, 2) })} />);
    expect(screen.queryByRole("button", { name: "จัดลำดับ" })).toBeNull();
  });

  it("empty: the Trip creator is led to the first item; a Member is told who adds it", () => {
    const { unmount } = render(<ItineraryList {...listProps({ items: [], canEdit: true })} />);
    expect(screen.getByRole("heading", { name: "ยังไม่มีกำหนดการ" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "เพิ่มกำหนดการแรก" }).getAttribute("href")).toBe("/trips/t1/itinerary?item=new");
    unmount();
    render(<ItineraryList {...listProps({ items: [] })} />);
    expect(screen.getByText("พอคนสร้างทริปใส่แผนแล้ว จะเห็นที่นี่")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("ItineraryItemSheet", () => {
  const base = { tripId: "t1", startDate: "2028-01-15", endDate: "2028-01-17", closeHref: "/trips/t1/itinerary" };

  it("offers only the Trip's days, starting on the given one", () => {
    render(<ItineraryItemSheet {...base} defaultDate="2028-01-16" action={ok} />);
    const day = screen.getByRole("combobox", { name: "วันไหน" }) as HTMLSelectElement;
    expect([...day.options].map((o) => o.textContent)).toEqual(["วันที่ 1 · ส. 15 ม.ค.", "วันที่ 2 · อา. 16 ม.ค.", "วันที่ 3 · จ. 17 ม.ค."]);
    expect(day.value).toBe("2028-01-16");
    expect(screen.getByRole("heading", { name: "เพิ่มกำหนดการ" })).toBeTruthy();
  });

  it("stops a save with no title or a non-http map link, and says which fields", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
    render(<ItineraryItemSheet {...base} action={action} />);
    fireEvent.change(screen.getByLabelText("ลิงก์แผนที่ (ไม่ใส่ก็ได้)"), { target: { value: "javascript:alert(1)" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "เพิ่มกำหนดการ" }));
    });
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("แก้ 2 ช่องก่อนบันทึก");
    expect(screen.getByText("ใส่ว่าทำอะไร")).toBeTruthy();
    expect(screen.getByText("ใช้ลิงก์ที่ขึ้นต้นด้วย https:// หรือ http://")).toBeTruthy();
    expect(document.activeElement?.getAttribute("name")).toBe("title");
  });

  it("checks the map link on leaving the field", () => {
    render(<ItineraryItemSheet {...base} action={ok} />);
    const map = screen.getByLabelText("ลิงก์แผนที่ (ไม่ใส่ก็ได้)");
    fireEvent.change(map, { target: { value: "ftp://example.com" } });
    expect(map.getAttribute("aria-invalid")).toBeNull();
    fireEvent.blur(map);
    expect(map.getAttribute("aria-invalid")).toBe("true");
  });

  it("edit: posts every field with the item, and links to delete", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
    const initial = { itemId: "i1", date: "2028-01-15", time: "14:00", title: "เช็กอิน", mapUrl: "https://example.com/m" };
    render(<ItineraryItemSheet {...base} initial={initial} action={action} deleteHref="?item=i1&delete=1" />);
    expect(screen.getByRole("link", { name: "ลบรายการนี้" }).getAttribute("href")).toBe("?item=i1&delete=1");
    fireEvent.click(screen.getByRole("button", { name: "ล้างเวลา" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "บันทึกการแก้ไข" }));
    });
    const data = action.mock.calls[0]![1];
    expect(Object.fromEntries(data.entries())).toEqual({
      tripId: "t1",
      itemId: "i1",
      date: "2028-01-15",
      time: "",
      title: "เช็กอิน",
      note: "",
      mapUrl: "https://example.com/m",
    });
  });

  it("keeps an item's date that is now outside the Trip, marked", () => {
    render(<ItineraryItemSheet {...base} initial={{ itemId: "i1", date: "2028-01-20", title: "x" }} action={ok} />);
    const day = screen.getByRole("combobox", { name: "วันไหน" }) as HTMLSelectElement;
    expect(day.value).toBe("2028-01-20");
    expect(day.options[0]!.textContent).toBe("พฤ. 20 ม.ค. · นอกวันทริป");
  });

  it("shows the server's field issues, and only a close for someone who is not the Trip creator", async () => {
    const invalid: FormAction = async () => ({ ok: false, error: "invalid", issues: [{ path: "date", code: "out_of_range" }] });
    const { unmount } = render(<ItineraryItemSheet {...base} action={invalid} />);
    fireEvent.change(screen.getByLabelText("ทำอะไร"), { target: { value: "เช็กอิน" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "เพิ่มกำหนดการ" }));
    });
    expect(screen.getByText("เลือกวันที่อยู่ในช่วงทริป")).toBeTruthy();
    unmount();

    render(<ItineraryItemSheet {...base} action={async () => ({ ok: false, error: "forbidden" })} />);
    fireEvent.change(screen.getByLabelText("ทำอะไร"), { target: { value: "เช็กอิน" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "เพิ่มกำหนดการ" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("เฉพาะคนสร้างทริปแก้กำหนดการได้");
    expect(screen.queryByRole("button", { name: "เพิ่มกำหนดการ" })).toBeNull();
    expect(screen.getByRole("link", { name: "ปิด" })).toBeTruthy();
  });
});

describe("DeleteItinerarySheet", () => {
  it("names the item, says it can't come back, and posts the item", async () => {
    const action = vi.fn<FormAction>(async () => ({ ok: true, data: undefined }));
    render(<DeleteItinerarySheet tripId="t1" item={{ itemId: "i1", title: "เช็กอิน" }} action={action} closeHref="?item=i1" listHref="/l" />);
    expect(screen.getByRole("heading", { name: "ลบ “เช็กอิน”?" })).toBeTruthy();
    expect(screen.getByText("ทุกคนในทริปจะไม่เห็นรายการนี้อีก ลบแล้วเอาคืนไม่ได้")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ยกเลิก" }).getAttribute("href")).toBe("?item=i1");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ลบรายการ" }));
    });
    const data = action.mock.calls[0]![1];
    expect([data.get("tripId"), data.get("itemId")]).toEqual(["t1", "i1"]);
  });

  it("says when the delete failed, and drops the confirm when refused", async () => {
    const { unmount } = render(<DeleteItinerarySheet tripId="t1" item={{ itemId: "i1", title: "x" }} action={async () => ({ ok: false, error: "failed" })} closeHref="/c" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ลบรายการ" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("ลบไม่สำเร็จ ลองอีกครั้ง");
    unmount();
    render(<DeleteItinerarySheet tripId="t1" item={{ itemId: "i1", title: "x" }} action={async () => ({ ok: false, error: "forbidden" })} closeHref="/c" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ลบรายการ" }));
    });
    expect(screen.queryByRole("button", { name: "ลบรายการ" })).toBeNull();
    expect(screen.getByRole("link", { name: "ปิด" })).toBeTruthy();
  });
});
