// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DateRange } from "@/domain/date-range";
import { getStrings } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { DateRangeField } from "./date-range-field";

// The count never breaks from its unit: no-break spaces after the dot and before the unit (designer, PR #267).
const NBSP = "\u00A0";

// vaul measures and listens for media queries; jsdom has neither.
vi.stubGlobal(
  "matchMedia",
  (query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }) as unknown as MediaQueryList,
);
// Radix Presence matches the animation by CSS.escape(name); jsdom has no CSS global.
if (!globalThis.CSS?.escape) vi.stubGlobal("CSS", { escape: (value: string) => value });

afterEach(cleanup);

const t = getStrings().tp.dateRange;
const TODAY = "2026-12-06";
const LABEL = "วันที่เดินทาง";

function Harness({ initial = { start: "", end: "" }, onChange, error, locked }: { initial?: DateRange; onChange?: (range: DateRange) => void; error?: string; locked?: boolean }) {
  const [range, setRange] = useState(initial);
  return (
    <DateRangeField
      label={LABEL}
      start={range.start}
      end={range.end}
      today={TODAY}
      help="เลือกได้ทั้งอดีตและอนาคต"
      error={error}
      locked={locked}
      onChange={(next) => {
        setRange(next);
        onChange?.(next);
      }}
    />
  );
}

// hidden: an open sheet hides the page behind it from screen readers, and jsdom never finishes its close animation.
const field = () => screen.getByRole("button", { name: new RegExp(`^${LABEL}`), hidden: true });
const open = async () => {
  fireEvent.click(field());
  await waitFor(() => screen.getByRole("dialog"));
};
const day = (name: string) => screen.getByRole("button", { name });
const tap = (name: string) => fireEvent.click(day(name));
const cellOf = (name: string) => day(name).closest('[role="gridcell"]')!;

describe("DateRangeField, locked (SUC-79)", () => {
  it("still says its range and why, can be reached, and never opens the sheet", () => {
    render(<Harness initial={{ start: "2026-12-28", end: "2027-01-02" }} locked />);
    expect(field().getAttribute("aria-disabled")).toBe("true");
    expect(field().getAttribute("aria-haspopup")).toBeNull();
    // Not `disabled`: a screen reader can still land on it and hear the reason in the help line.
    expect((field() as HTMLButtonElement).disabled).toBe(false);
    expect(field().textContent).toContain(`28 ธ.ค. 2569 – 2 ม.ค. 2570 ·${NBSP}6${NBSP}วัน`);
    expect(document.getElementById(field().getAttribute("aria-describedby")!)?.textContent).toBe("เลือกได้ทั้งอดีตและอนาคต");
    expect(field().className).toContain("border-dashed");
    expect(field().className).toContain("text-ink-muted");
    fireEvent.click(field());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("DateRangeField (SUC-88)", () => {
  it("is one button that says what it is for, and opens the sheet", async () => {
    render(<Harness />);
    expect(field().getAttribute("aria-haspopup")).toBe("dialog");
    expect(field().textContent).toContain(t.placeholder);
    expect(screen.getByText("เลือกได้ทั้งอดีตและอนาคต")).toBeTruthy();

    await open();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(LABEL)).toBeTruthy();
    expect(within(dialog).getByText(t.hint.none)).toBeTruthy();
    // Nothing to use yet.
    const use = within(dialog).getByRole("button", { name: t.pickEndFirst });
    expect(use.getAttribute("aria-disabled")).toBe("true");
  });

  it("tap the start, then the end; the button says the range and fills the field", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await open();

    tap("28 ธันวาคม 2569");
    expect(screen.getByText(t.hint.start)).toBeTruthy();
    expect(day("28 ธันวาคม 2569, วันไป")).toBeTruthy();
    expect(screen.getByRole("button", { name: t.pickEndFirst })).toBeTruthy();

    tap("2 มกราคม 2570");
    expect(screen.getByText(t.hint.range)).toBeTruthy();
    expect(day("2 มกราคม 2570, วันกลับ")).toBeTruthy();
    expect(day("30 ธันวาคม 2569, อยู่ในช่วง")).toBeTruthy();
    // Nothing reaches the form until the range is confirmed.
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: `ใช้ 28 ธ.ค. 2569 – 2 ม.ค. 2570 ·${NBSP}6${NBSP}วัน` }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ start: "2026-12-28", end: "2027-01-02" });
    expect(field().textContent).toContain(`28 ธ.ค. 2569 – 2 ม.ค. 2570 ·${NBSP}6${NBSP}วัน`);
    await waitFor(() => expect(screen.getByRole("dialog").getAttribute("data-state")).toBe("closed"));
  });

  it("the same day twice makes a one-day range", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await open();
    tap("31 ธันวาคม 2569");
    tap("31 ธันวาคม 2569, วันไป");
    expect(day("31 ธันวาคม 2569, วันไปและวันกลับ")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: `ใช้ 31 ธ.ค. ·${NBSP}1${NBSP}วัน` }));
    expect(onChange).toHaveBeenCalledWith({ start: "2026-12-31", end: "2026-12-31" });
  });

  it("a tap before the start moves the start; a tap on a finished range starts again", async () => {
    render(<Harness initial={{ start: "2026-12-28", end: "2027-01-02" }} />);
    await open();
    expect(screen.getByText(t.hint.range)).toBeTruthy();

    tap("30 ธันวาคม 2569, อยู่ในช่วง");
    expect(day("30 ธันวาคม 2569, วันไป")).toBeTruthy();
    expect(day("2 มกราคม 2570")).toBeTruthy();

    tap("20 ธันวาคม 2569");
    expect(day("20 ธันวาคม 2569, วันไป")).toBeTruthy();
    expect(day("30 ธันวาคม 2569")).toBeTruthy();
    expect(screen.getByText(t.hint.start)).toBeTruthy();
  });

  it("closing with ✕ keeps the old value, and the next open starts from it", async () => {
    const onChange = vi.fn();
    render(<Harness initial={{ start: "2026-12-28", end: "2027-01-02" }} onChange={onChange} />);
    await open();
    tap("10 ธันวาคม 2569");
    fireEvent.click(screen.getByRole("button", { name: getStrings().tp.close }));
    expect(onChange).not.toHaveBeenCalled();
    expect(field().textContent).toContain(`28 ธ.ค. 2569 – 2 ม.ค. 2570 ·${NBSP}6${NBSP}วัน`);

    await open();
    expect(day("28 ธันวาคม 2569, วันไป")).toBeTruthy();
  });

  it("each month is a grid of weeks; start and end are the selected cells; today is marked", async () => {
    render(<Harness initial={{ start: "2026-12-28", end: "2027-01-02" }} />);
    await open();
    // This year's months by name only; another year's with the Buddhist-era year.
    const december = screen.getByRole("grid", { name: "ธันวาคม" });
    expect(screen.getByRole("grid", { name: "มกราคม 2570" })).toBeTruthy();
    expect(within(december).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([...t.weekdays]);
    expect(within(december).getAllByRole("columnheader")[0]!.getAttribute("aria-label")).toBe("วันอาทิตย์");
    // Five weeks under the weekday row.
    expect(within(december).getAllByRole("row")).toHaveLength(6);

    expect(cellOf("28 ธันวาคม 2569, วันไป").getAttribute("aria-selected")).toBe("true");
    expect(cellOf("2 มกราคม 2570, วันกลับ").getAttribute("aria-selected")).toBe("true");
    expect(cellOf("30 ธันวาคม 2569, อยู่ในช่วง").getAttribute("aria-selected")).toBe("false");
    expect(day("6 ธันวาคม 2569").getAttribute("aria-current")).toBe("date");
  });

  it("has one tab stop; arrows move by day and week, Page Up and Page Down by month", async () => {
    render(<Harness initial={{ start: "2026-12-28", end: "" }} />);
    await open();
    const stops = () => within(screen.getByRole("dialog")).getAllByRole("button").filter((b) => b.closest('[role="gridcell"]') && b.tabIndex === 0);
    // The start is where the keyboard begins.
    expect(stops()).toEqual([day("28 ธันวาคม 2569, วันไป")]);

    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    day("28 ธันวาคม 2569, วันไป").focus();
    press("ArrowRight");
    expect(document.activeElement).toBe(day("29 ธันวาคม 2569"));
    press("ArrowDown");
    expect(document.activeElement).toBe(day("5 มกราคม 2570"));
    press("ArrowLeft");
    expect(document.activeElement).toBe(day("4 มกราคม 2570"));
    press("ArrowUp");
    expect(document.activeElement).toBe(day("28 ธันวาคม 2569, วันไป"));
    press("PageDown");
    expect(document.activeElement).toBe(day("28 มกราคม 2570"));
    press("PageUp");
    press("PageUp");
    expect(document.activeElement).toBe(day("28 พฤศจิกายน 2569"));
    expect(stops()).toEqual([day("28 พฤศจิกายน 2569")]);
  });

  it("shows an error under the field, as its description, and marks it for the form", () => {
    render(<Harness error="เลือกวันไปและวันกลับก่อน" />);
    expect(field().getAttribute("data-invalid")).toBe("true");
    const message = screen.getByText("เลือกวันไปและวันกลับก่อน");
    expect(field().getAttribute("aria-describedby")).toBe(message.id);
  });

  it("speaks English with Gregorian years", async () => {
    const en = getStrings("en");
    render(
      <StringsProvider locale="en" strings={en}>
        <DateRangeField label="Trip dates" start="2026-12-28" end="2027-01-02" today={TODAY} onChange={() => {}} />
      </StringsProvider>,
    );
    const button = screen.getByRole("button", { name: /^Trip dates/ });
    expect(button.textContent).toContain(`28 Dec 2026 – 2 Jan 2027 ·${NBSP}6${NBSP}days`);
    fireEvent.click(button);
    await waitFor(() => screen.getByRole("dialog"));
    expect(screen.getByRole("grid", { name: "January 2027" })).toBeTruthy();
    expect(day("28 December 2026, start date")).toBeTruthy();
    expect(screen.getByRole("button", { name: `Use 28 Dec 2026 – 2 Jan 2027 ·${NBSP}6${NBSP}days` })).toBeTruthy();
  });

  it("keeps the count with its unit on a narrow screen: the four strings are the designer's (PR #267)", () => {
    const th = getStrings().tp.dateRange;
    const en = getStrings("en").tp.dateRange;
    expect(th.value).toBe("{range} ·\u00A0{days}\u00A0วัน");
    expect(th.use).toBe("ใช้ {range} ·\u00A0{days}\u00A0วัน");
    expect(en.value).toBe("{range} ·\u00A0{days}\u00A0{days|day|days}");
    expect(en.use).toBe("Use {range} ·\u00A0{days}\u00A0{days|day|days}");
    // One day, in English: the singular keeps its no-break space too.
    render(
      <StringsProvider locale="en" strings={getStrings("en")}>
        <DateRangeField label="Trip dates" start="2026-12-31" end="2026-12-31" today={TODAY} onChange={() => {}} />
      </StringsProvider>,
    );
    expect(screen.getByRole("button", { name: /^Trip dates/ }).textContent).toContain(`31 Dec ·${NBSP}1${NBSP}day`);
  });
});
