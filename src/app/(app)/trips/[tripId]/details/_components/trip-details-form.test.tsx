// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import type { ItineraryItemsOutside, TripDetailsView } from "@/server/data/trip-details";
import { getStrings } from "@/strings";
import { StringsProvider } from "@/strings/client";
import { en } from "@/strings/en";

// vaul measures and listens for media queries; jsdom has neither.
vi.stubGlobal(
  "matchMedia",
  (query: string) =>
    ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList,
);
// Radix Presence matches the animation by CSS.escape(name); jsdom has no CSS global.
if (!globalThis.CSS?.escape) vi.stubGlobal("CSS", { escape: (value: string) => value });

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
/**
 * A save that went through redirects on the server, so the action never answers while the form is up.
 * React holds every later transition as pending until an earlier async one ends, so each test settles
 * its own after the form is gone.
 */
const unanswered: Array<() => void> = [];
const redirected = () => new Promise<ActionResult<ItineraryItemsOutside>>((resolve) => unanswered.push(() => resolve({ ok: false, error: "failed" })));
const action = vi.fn<(tripId: string, details: unknown) => Promise<ActionResult<ItineraryItemsOutside>>>(redirected);
vi.mock("../actions", () => ({ updateTripDetailsAction: (tripId: string, details: unknown) => action(tripId, details) }));

const { TripDetailsForm } = await import("./trip-details-form");

const strings = getStrings();
// The count never breaks from its unit: no-break spaces after the dot and before the unit (designer, PR #267).
const NBSP = "\u00A0";
const t = strings.trip.details;
const labels = strings.createTrip.details;
const errors = strings.createTrip.errors;

const DETAILS: TripDetailsView = {
  tripId: "t1",
  name: "เชียงใหม่ปีใหม่",
  destination: "เชียงใหม่",
  startDate: "2026-12-28",
  endDate: "2027-01-02",
  datesLock: null,
  readOnly: false,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-06T03:00:00.000Z"));
  action.mockReset().mockImplementation(redirected);
  refresh.mockReset();
});
afterEach(async () => {
  cleanup();
  await act(async () => {
    for (const settle of unanswered.splice(0)) settle();
  });
  vi.useRealTimers();
});

const nameField = () => screen.getByLabelText(labels.name) as HTMLInputElement;
const destinationField = () => screen.getByLabelText(labels.destination) as HTMLInputElement;
// hidden: an open sheet hides the page behind it, and jsdom never finishes its close animation.
const datesField = () => screen.getByRole("button", { name: new RegExp(`^${labels.dates}`), hidden: true });
const saveButton = () => screen.getByRole("button", { name: strings.trip.settings.save, hidden: true });
const save = async () => {
  await act(async () => {
    fireEvent.click(saveButton());
  });
};
const describedBy = (element: HTMLElement) => document.getElementById(element.getAttribute("aria-describedby") ?? "")?.textContent;

/** Opens the sheet, taps a start and an end, and uses the range. */
async function pickDates(start: string, end: string) {
  fireEvent.click(datesField());
  const dialog = await waitFor(() => screen.getByRole("dialog"));
  fireEvent.click(screen.getByRole("button", { name: start }));
  fireEvent.click(screen.getByRole("button", { name: end }));
  fireEvent.click(screen.getByRole("button", { name: /^ใช้ / }));
  // jsdom never ends the close animation by itself: end it, so the page is no longer hidden.
  for (const node of [dialog, ...dialog.querySelectorAll("*"), ...document.querySelectorAll("[data-vaul-overlay]")]) {
    fireEvent.animationEnd(node, { animationName: "slideToBottom" });
    fireEvent.animationEnd(node, { animationName: "fadeOut" });
  }
}

describe("TripDetailsForm (SUC-79)", () => {
  it("shows the Trip's name, destination and dates in Create trip's order, with the help lines", () => {
    render(<TripDetailsForm details={DETAILS} />);
    expect(nameField().value).toBe("เชียงใหม่ปีใหม่");
    expect(destinationField().value).toBe("เชียงใหม่");
    expect(datesField().textContent).toContain(`28 ธ.ค. 2569 – 2 ม.ค. 2570 ·${NBSP}6${NBSP}วัน`);
    expect(describedBy(nameField())).toBe(t.nameHelp);
    expect(describedBy(datesField())).toBe(t.datesHelp);
    expect(screen.getByText(t.lookHint)).toBeTruthy();
    const order = [nameField(), destinationField(), datesField(), saveButton()];
    for (const [i, element] of order.entries()) {
      if (i > 0) expect(order[i - 1]!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(nameField().maxLength).toBe(60);
    expect(destinationField().maxLength).toBe(60);
  });

  it("sends what was typed and picked, for this Trip", async () => {
    render(<TripDetailsForm details={DETAILS} />);
    fireEvent.change(nameField(), { target: { value: "เชียงใหม่ 5 วัน" } });
    fireEvent.change(destinationField(), { target: { value: "เชียงราย" } });
    await pickDates("3 มกราคม 2570", "5 มกราคม 2570");
    await save();
    expect(action).toHaveBeenCalledWith("t1", { name: "เชียงใหม่ 5 วัน", destination: "เชียงราย", startDate: "2027-01-03", endDate: "2027-01-05" });
    // The server redirects to Trip settings: nothing else shows here.
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("asks for a name and a destination before sending, at the fields", async () => {
    render(<TripDetailsForm details={DETAILS} />);
    fireEvent.change(nameField(), { target: { value: "  " } });
    fireEvent.change(destinationField(), { target: { value: "" } });
    await save();
    expect(action).not.toHaveBeenCalled();
    expect(describedBy(nameField())).toBe(errors.name);
    expect(describedBy(destinationField())).toBe(errors.destination);
    expect(document.activeElement).toBe(nameField());
  });

  it("puts the server's field refusals under the fields", async () => {
    action.mockResolvedValueOnce({
      ok: false,
      error: "invalid",
      issues: [
        { path: "details.destination", code: "too_big" },
        { path: "details.endDate", code: "custom" },
      ],
    });
    render(<TripDetailsForm details={DETAILS} />);
    await save();
    expect(describedBy(destinationField())).toBe(errors.destination);
    expect(describedBy(datesField())).toBe(errors.beforeStart);
    expect(datesField().dataset.invalid).toBe("true");
  });

  it("names the Itinerary items the new dates leave out, and keeps what was typed", async () => {
    action.mockResolvedValueOnce({
      ok: true,
      data: {
        count: 2,
        items: [
          { title: "ดอยสุเทพ", date: "2027-01-03" },
          { title: "ตลาดวโรรส", date: "2027-01-04" },
        ],
      },
    });
    render(<TripDetailsForm details={DETAILS} />);
    fireEvent.change(nameField(), { target: { value: "ชื่อใหม่" } });
    await save();
    const banner = screen.getByRole("alert");
    expect(banner.textContent).toContain("วันที่ใหม่ไม่ครอบกำหนดการ 2 รายการ");
    expect(banner.textContent).toContain("ดอยสุเทพ (3 ม.ค.) และ ตลาดวโรรส (4 ม.ค.) ย้ายหรือลบ 2 รายการนี้ในกำหนดการก่อน แล้วค่อยเปลี่ยนวันที่");
    // Above the fields.
    expect(banner.compareDocumentPosition(nameField()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(nameField().value).toBe("ชื่อใหม่");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("names three items at most, then counts the rest", async () => {
    const items = [
      { title: "หนึ่ง", date: "2027-01-03" },
      { title: "สอง", date: "2027-01-04" },
      { title: "สาม", date: "2027-01-05" },
    ];
    action.mockResolvedValueOnce({ ok: true, data: { count: 5, items } });
    render(<TripDetailsForm details={DETAILS} />);
    await save();
    expect(screen.getByRole("alert").textContent).toContain("หนึ่ง (3 ม.ค.), สอง (4 ม.ค.), สาม (5 ม.ค.) และอีก 2 รายการ ย้ายหรือลบ 5 รายการนี้");
    cleanup();

    action.mockResolvedValueOnce({ ok: true, data: { count: 1, items: items.slice(0, 1) } });
    render(
      <StringsProvider locale="en" strings={en}>
        <TripDetailsForm details={DETAILS} />
      </StringsProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.trip.settings.save }));
    });
    const banner = screen.getByRole("alert").textContent;
    expect(banner).toContain("The new dates leave out 1 Itinerary item");
    expect(banner).toContain("หนึ่ง (3 Jan). Move or delete it in the Itinerary first, then change the dates.");
  });

  it("locks the dates with the reason once the Settlement has started; the rest can still change", async () => {
    render(<TripDetailsForm details={{ ...DETAILS, datesLock: "settlement" }} />);
    expect(datesField().getAttribute("aria-disabled")).toBe("true");
    expect(describedBy(datesField())).toBe(t.datesLocked.settlement);
    fireEvent.click(datesField());
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.change(nameField(), { target: { value: "ชื่อใหม่" } });
    await save();
    expect(action).toHaveBeenCalledWith("t1", { name: "ชื่อใหม่", destination: "เชียงใหม่", startDate: "2026-12-28", endDate: "2027-01-02" });
  });

  it("says so and reloads when the Settlement started while the form was open", async () => {
    action.mockResolvedValueOnce({ ok: false, error: "invalid", issues: [{ path: "dates", code: "settlement_started" }] });
    render(<TripDetailsForm details={DETAILS} />);
    await save();
    expect(screen.getByRole("alert").textContent).toContain(t.datesLocked.settlement);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("is read-only on a Closed or archived Trip: no Save, and the reason under the dates", () => {
    for (const lock of ["closed", "archived"] as const) {
      render(<TripDetailsForm details={{ ...DETAILS, datesLock: lock, readOnly: true }} />);
      expect(nameField().disabled).toBe(true);
      expect(destinationField().disabled).toBe(true);
      expect(datesField().getAttribute("aria-disabled")).toBe("true");
      expect(describedBy(datesField())).toBe(t.datesLocked[lock]);
      // Nothing can change, so the line says "details", not only "dates"; and no tip on naming a Trip.
      expect(t.datesLocked[lock]).toContain("แก้รายละเอียดไม่ได้");
      expect(screen.queryByText(t.nameHelp)).toBeNull();
      expect(screen.queryByRole("button", { name: strings.trip.settings.save })).toBeNull();
      cleanup();
    }
  });

  it("says who can edit when the server refuses the person, and asks to try again when it fails", async () => {
    action.mockResolvedValueOnce({ ok: false, error: "forbidden" });
    render(<TripDetailsForm details={DETAILS} />);
    await save();
    expect(screen.getByRole("alert").textContent).toContain(t.notCreator);

    action.mockResolvedValueOnce({ ok: false, error: "failed" });
    await save();
    expect(screen.getByRole("alert").textContent).toContain(strings.trip.settings.failed);

    action.mockResolvedValueOnce({ ok: false, error: "rate_limited" });
    await save();
    expect(screen.getByRole("alert").textContent).toContain(strings.limits.tryLater);
  });
});
