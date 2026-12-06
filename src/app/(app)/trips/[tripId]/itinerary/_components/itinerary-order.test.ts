import { getStrings } from "@/strings";
import { describe, expect, it } from "vitest";
import {
  dayLabel,
  groupItinerary,
  isMapUrl,
  itineraryHref,
  itineraryOpenerId,
  mapHref,
  moveItem,
  nextItinerary,
  readItineraryTarget,
  slotPosition,
  sortDay,
  tripDays,
  type ItineraryEntry,
} from "./itinerary-order";

const item = (itemId: string, date: string, time?: string): ItineraryEntry => ({ itemId, date, time, title: itemId });
const ids = (list: ItineraryEntry[]) => list.map((i) => i.itemId);

describe("sortDay", () => {
  it("puts timed items first, earliest first, then untimed ones in saved order", () => {
    const day = [item("u1", "d"), item("t14", "d", "14:00"), item("u2", "d"), item("t09", "d", "09:00"), item("t09b", "d", "09:00")];
    expect(ids(sortDay(day))).toEqual(["t09", "t09b", "t14", "u1", "u2"]);
  });
});

describe("groupItinerary", () => {
  it("lists every Trip day, empty ones too, then dates outside the Trip", () => {
    const days = groupItinerary([item("late", "2028-01-22"), item("a", "2028-01-16"), item("early", "2028-01-10")], "2028-01-15", "2028-01-17");
    expect(days.map((d) => [d.date, d.dayNumber, ids(d.items)])).toEqual([
      ["2028-01-15", 1, []],
      ["2028-01-16", 2, ["a"]],
      ["2028-01-17", 3, []],
      ["2028-01-10", null, ["early"]],
      ["2028-01-22", null, ["late"]],
    ]);
  });

  it("counts days across a month end", () => {
    expect(tripDays("2028-01-30", "2028-02-02")).toEqual(["2028-01-30", "2028-01-31", "2028-02-01", "2028-02-02"]);
    expect(tripDays("2028-02-02", "2028-01-30")).toEqual([]);
  });
});

describe("moveItem", () => {
  const saved = [item("u1", "d1"), item("t", "d1", "10:00"), item("u2", "d1"), item("x", "d2"), item("u3", "d1")];

  it("swaps an untimed item with the next untimed one on the same day, skipping others", () => {
    expect(ids(moveItem(saved, "u2", "down"))).toEqual(["u1", "t", "u3", "x", "u2"]);
    expect(ids(moveItem(saved, "u2", "up"))).toEqual(["u2", "t", "u1", "x", "u3"]);
  });

  it("does nothing at an end, or for an item its time places", () => {
    expect(moveItem(saved, "u1", "up")).toBe(saved);
    expect(moveItem(saved, "t", "down")).toBe(saved);
    expect(moveItem(saved, "nope", "up")).toBe(saved);
  });

  it("says where an item sits among the items it can swap with", () => {
    expect(slotPosition(saved, "u2")).toEqual({ position: 2, count: 3 });
    expect(slotPosition(saved, "t")).toEqual({ position: 1, count: 1 });
  });
});

describe("map links", () => {
  it("accepts only http and https", () => {
    expect(isMapUrl("https://example.com/map/1")).toBe(true);
    expect(isMapUrl(" http://example.com ")).toBe(true);
    expect(isMapUrl("javascript:alert(1)")).toBe(false);
    expect(isMapUrl("ftp://example.com")).toBe(false);
    expect(isMapUrl("example.com")).toBe(false);
    expect(isMapUrl("")).toBe(false);
    expect(isMapUrl(`https://example.com/${"a".repeat(2000)}`)).toBe(false);
  });

  it("asks LINE to open the link outside the app, and drops anything else", () => {
    expect(mapHref("https://example.com/map?q=1")).toBe("https://example.com/map?q=1&openExternalBrowser=1");
    expect(mapHref("javascript:alert(1)")).toBeUndefined();
    expect(mapHref(undefined)).toBeUndefined();
  });
});

describe("labels and links", () => {
  it("writes a Trip day and a date outside the Trip", () => {
    expect(dayLabel("2028-01-15", 1, getStrings().itinerary, "th")).toBe("วันที่ 1 · ส. 15 ม.ค.");
    expect(dayLabel("2028-01-16", null, getStrings().itinerary, "th")).toBe("อา. 16 ม.ค. · นอกวันทริป");
  });

  it("builds the sheet links and reads them back", () => {
    const base = "/trips/t1/itinerary";
    const targets = [{ sheet: "new" }, { sheet: "new", date: "2028-01-16" }, { sheet: "edit", itemId: "i1" }, { sheet: "delete", itemId: "i1" }] as const;
    for (const target of targets) {
      const href = itineraryHref(base, target);
      expect(readItineraryTarget(new URL(href, "https://x.test").searchParams)).toEqual(target);
    }
    expect(itineraryHref(base, { sheet: "delete", itemId: "i1" })).toBe("/trips/t1/itinerary?item=i1&delete=1");
    expect(readItineraryTarget(new URLSearchParams("item=new&date=bad"))).toEqual({ sheet: "new" });
    expect(readItineraryTarget(new URLSearchParams(""))).toBeNull();
  });

  it("names the opener of each sheet", () => {
    expect(itineraryOpenerId({ sheet: "new" })).toBe("itinerary-add");
    expect(itineraryOpenerId({ sheet: "new", date: "2028-01-16" })).toBe("itinerary-add-2028-01-16");
    expect(itineraryOpenerId({ sheet: "delete", itemId: "i1" })).toBe("itinerary-edit-i1");
  });
});

describe("nextItinerary (Trip home)", () => {
  // A 3-day Trip, 15 to 17 Jan 2028.
  const items = [
    item("u1", "2028-01-15"),
    item("t1", "2028-01-15", "14:00"),
    item("t2", "2028-01-16", "09:00"),
    item("u2", "2028-01-17"),
    item("off", "2028-01-20"),
  ];
  const next = (today: string) => nextItinerary(items, "2028-01-15", "2028-01-17", today);

  it("before the Trip: the first three from day 1, in the order the screen shows", () => {
    expect(next("2027-12-01").map((i) => [i.itemId, i.isToday])).toEqual([
      ["t1", false],
      ["u1", false],
      ["t2", false],
    ]);
  });

  it("during the Trip: from today on, today's marked", () => {
    expect(next("2028-01-16").map((i) => [i.itemId, i.isToday])).toEqual([
      ["t2", true],
      ["u2", false],
    ]);
  });

  it("leaves out dates outside the Trip, so nothing is left after its last planned day", () => {
    expect(next("2028-01-18")).toEqual([]);
  });
});
