// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ReceiptThumb } from "./receipt-viewer";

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
});

let now = 0;
const setScale = (scale: number) => Object.defineProperty(window, "visualViewport", { configurable: true, value: { scale } });

beforeEach(() => {
  now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  setScale(1);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const open = async () => {
  render(<ReceiptThumb src="/api/receipts/r1" alt="รูปใบเสร็จของ ข้าวเย็น" />);
  fireEvent.click(screen.getByRole("button", { name: "ดูรูปใบเสร็จเต็มจอ" }));
  const dialog = await screen.findByRole("dialog", { name: "รูปใบเสร็จ" });
  const area = dialog.querySelector("img")!.parentElement!;
  return { dialog, area };
};
type Finger = { clientX: number; clientY: number };
type TouchInit = { touches: Finger[]; changedTouches?: Finger[] };
// react-remove-scroll (inside the modal dialog) reads changedTouches on every touch, so give it some.
const touch = {
  start: (el: HTMLElement, init: TouchInit) => fireEvent.touchStart(el, { changedTouches: init.touches, ...init }),
  move: (el: HTMLElement, init: TouchInit) => fireEvent.touchMove(el, { changedTouches: init.touches, ...init }),
  end: (el: HTMLElement, init: TouchInit) => fireEvent.touchEnd(el, { changedTouches: init.touches, ...init }),
};
const finger =(y: number, x = 100) => ({ clientX: x, clientY: y });
/** One finger down at y=100, then to y=100+dy over `ms` milliseconds (slow by default: no flick). */
const drag = (area: HTMLElement, dy: number, ms = 1000, dx = 0) => {
  touch.start(area, { touches: [finger(100)] });
  now += ms;
  touch.move(area, { touches: [finger(100 + dy, 100 + dx)] });
  touch.end(area, { touches: [], changedTouches: [finger(100 + dy, 100 + dx)] });
};

describe("The Receipt viewer closes from a bottom bar, or with a swipe down (SUC-75 item 11)", () => {
  it("puts the close button in a bottom bar after the image, and no button in the title row", async () => {
    const { dialog } = await open();
    const close = screen.getByRole("button", { name: "ปิดรูปใบเสร็จ" });
    expect(close.textContent).toBe("ปิดรูปใบเสร็จ");
    expect(close.hasAttribute("aria-label")).toBe(false);
    const image = dialog.querySelector("img")!;
    expect(image.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const title = screen.getByText("รูปใบเสร็จ", { selector: "h2" });
    expect(title.parentElement!.querySelector("button")).toBeNull();
    expect(dialog.querySelectorAll("button")).toHaveLength(1);
  });

  // Designer on #320: a tall Slip overflowed the area (the grid row grew to the image), pushing its total under
  // the close bar. A row capped at the area's height lets the image's max-h-full fit it. jsdom has no layout.
  it("caps the image row at the area's height, so a tall Slip fits above the close bar", async () => {
    const { area } = await open();
    expect(area.className).toContain("grid-rows-[minmax(0,1fr)]");
    expect(area.className).toContain("min-h-0");
  });

  it("closes with Escape, and focus starts on the close button", async () => {
    await open();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "ปิดรูปใบเสร็จ" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closes with a 120px single-finger drag down", async () => {
    const { area } = await open();
    drag(area, 120);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closes with a fast downward flick even when short", async () => {
    const { area } = await open();
    drag(area, 40, 40);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("springs a 60px drag back and keeps the viewer open", async () => {
    const { area } = await open();
    touch.start(area, { touches: [finger(100)] });
    now += 1000;
    touch.move(area, { touches: [finger(160)] });
    expect(area.style.transform).toBe("translateY(60px)");
    touch.end(area, { touches: [], changedTouches: [finger(160)] });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(area.style.transform).toBe("");
  });

  it("does not close, or move the photo, for a two-finger move", async () => {
    const { area } = await open();
    touch.start(area, { touches: [finger(100), finger(100, 200)] });
    now += 1000;
    touch.move(area, { touches: [finger(250), finger(250, 200)] });
    expect(area.style.transform).toBe("");
    touch.end(area, { touches: [], changedTouches: [finger(250)] });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("drops the drag when a second finger lands mid-swipe", async () => {
    const { area } = await open();
    touch.start(area, { touches: [finger(100)] });
    now += 1000;
    touch.move(area, { touches: [finger(130)] });
    touch.start(area, { touches: [finger(130), finger(130, 200)] });
    touch.move(area, { touches: [finger(300), finger(300, 200)] });
    touch.end(area, { touches: [], changedTouches: [finger(300)] });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(area.style.transform).toBe("");
  });

  it("leaves a zoomed page alone", async () => {
    setScale(2);
    const { area } = await open();
    drag(area, 200);
    expect(area.style.transform).toBe("");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("leaves sideways and upward drags to the photo", async () => {
    const { area } = await open();
    drag(area, 40, 1000, 150);
    drag(area, -200);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("does not follow the finger under reduced motion, but still closes past 96px", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(((query: string) => ({ matches: query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} })) as never);
    const { area } = await open();
    touch.start(area, { touches: [finger(100)] });
    now += 1000;
    touch.move(area, { touches: [finger(160)] });
    expect(area.style.transform).toBe("");
    touch.end(area, { touches: [], changedTouches: [finger(160)] });
    expect(screen.getByRole("dialog")).toBeTruthy();
    touch.start(area, { touches: [finger(100)] });
    now += 1000;
    touch.move(area, { touches: [finger(220)] });
    expect(area.style.transform).toBe("");
    touch.end(area, { touches: [], changedTouches: [finger(220)] });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
