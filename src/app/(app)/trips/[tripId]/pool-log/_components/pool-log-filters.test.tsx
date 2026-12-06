// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { C1, C2 } from "./fixtures.test-data";
import { PoolLogFilterBar } from "./pool-log-filter-bar";
import { PoolLogSearch } from "./pool-log-search";
import type { PoolLogFilterOptions } from "./types";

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

const BASE = "/trips/t1/pool-log";
const options: PoolLogFilterOptions = {
  members: [
    { memberId: "m1", displayName: "นุ่น", isViewer: true },
    { memberId: "m2", displayName: "กาย" },
  ],
  collections: [C2, C1],
  days: ["2027-01-15", "2027-01-03"],
};

describe("PoolLogFilterBar", () => {
  it("shows a chip per filter with two or more choices", () => {
    render(<PoolLogFilterBar basePath={BASE} filters={{}} options={{ ...options, collections: [C1] }} />);
    const chips = within(screen.getByRole("group", { name: "ตัวกรอง" })).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual(["สมาชิก", "วันที่"]);
  });

  it("a chip that is on names its value, in words as well as fill", () => {
    render(<PoolLogFilterBar basePath={BASE} filters={{ collection: "c2" }} options={options} />);
    expect(screen.getByRole("button", { name: "รอบเก็บเงิน: ค่าที่พัก เปลี่ยนตัวกรอง" }).textContent).toContain("ค่าที่พัก");
  });

  it("opens a sheet of links that keep the other filters and start paging over", () => {
    render(<PoolLogFilterBar basePath={BASE} filters={{ q: "ก", date: "2027-01-03", limit: 90 }} options={options} />);
    fireEvent.click(screen.getByRole("button", { name: "สมาชิก" }));
    const sheet = screen.getByRole("dialog", { name: "กรองตามสมาชิก" });
    const links = within(sheet).getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["ทุกคน", `${BASE}?q=%E0%B8%81&date=2027-01-03`],
      ["นุ่น (ฉัน)", `${BASE}?q=%E0%B8%81&member=m1&date=2027-01-03`],
      ["กาย", `${BASE}?q=%E0%B8%81&member=m2&date=2027-01-03`],
    ]);
    expect(links[0]?.getAttribute("aria-current")).toBe("true");
  });

  it("marks the current choice and offers to clear it", () => {
    render(<PoolLogFilterBar basePath={BASE} filters={{ date: "2027-01-03" }} options={options} />);
    fireEvent.click(screen.getByRole("button", { name: /วันที่: 3 ม.ค./ }));
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByRole("link", { name: "3 ม.ค." }).getAttribute("aria-current")).toBe("true");
    expect(within(sheet).getByRole("link", { name: "ทุกวัน" }).getAttribute("href")).toBe(BASE);
  });
});

// SUC-84: the digest card opens the Pool log on its window; the chip says so, and one tap clears it.
describe("PoolLogFilterBar, the digest window", () => {
  const WINDOW = "14 ม.ค. 20:00 – 15 ม.ค. 20:00";

  it("shows a chip with the 20:00 to 20:00 dates, first in the chip row, as on", () => {
    render(<PoolLogFilterBar basePath={BASE} filters={{ window: "2027-01-15" }} options={options} />);
    const chip = screen.getByRole("link", { name: `ช่วงเวลา: ${WINDOW} กดเพื่อล้าง` });
    expect(chip.textContent).toBe(WINDOW);
    expect(chip.getAttribute("aria-current")).toBe("true");
    // First in its row, before สมาชิก.
    expect(chip.parentElement!.firstElementChild).toBe(chip);
    expect(screen.getByRole("button", { name: "สมาชิก" })).toBeTruthy();
  });

  it("one tap clears the window and keeps the other filters", () => {
    render(<PoolLogFilterBar basePath={BASE} filters={{ window: "2027-01-15", dir: "out" }} options={options} />);
    expect(screen.getByRole("link", { name: /^ช่วงเวลา:/ }).getAttribute("href")).toBe(`${BASE}?dir=out`);
  });

  it("shows even when there is nothing else to filter by", () => {
    render(<PoolLogFilterBar basePath={BASE} filters={{ window: "2027-01-15" }} options={{ members: [], collections: [], days: [] }} />);
    expect(screen.getByRole("link", { name: /^ช่วงเวลา:/ }).getAttribute("href")).toBe(BASE);
  });

  it("is not there without a window", () => {
    render(<PoolLogFilterBar basePath={BASE} filters={{}} options={options} />);
    expect(screen.queryByRole("link", { name: /^ช่วงเวลา:/ })).toBeNull();
  });
});

describe("PoolLogFilterBar, Stage 2", () => {
  const stage2: PoolLogFilterOptions = {
    ...options,
    directions: ["in", "out"],
    categories: [
      { categoryId: "food", name: "อาหาร" },
      { categoryId: "stay", name: "ที่พัก" },
    ],
  };
  const dirLinks = () =>
    within(screen.getByRole("group", { name: "เงินเข้าหรือออก" }))
      .getAllByRole("link")
      .map((l) => [l.textContent, l.getAttribute("href"), l.getAttribute("aria-current")]);

  it("shows ทั้งหมด, เงินเข้า and เงินออก only when there is money both ways", () => {
    render(<PoolLogFilterBar basePath={BASE} filters={{}} options={{ ...stage2, directions: ["in"] }} />);
    expect(screen.queryByRole("group", { name: "เงินเข้าหรือออก" })).toBeNull();
    cleanup();
    render(<PoolLogFilterBar basePath={BASE} filters={{ member: "m1", limit: 60 }} options={stage2} />);
    expect(dirLinks()).toEqual([
      ["ทั้งหมด", `${BASE}?member=m1`, "true"],
      ["เงินเข้า", `${BASE}?dir=in&member=m1`, null],
      ["เงินออก", `${BASE}?dir=out&member=m1`, null],
    ]);
  });

  it("a category means money out: เงินออก is on, and เงินเข้า or ทั้งหมด clear it", () => {
    render(<PoolLogFilterBar basePath={BASE} filters={{ category: "food" }} options={stage2} />);
    expect(dirLinks()).toEqual([
      ["ทั้งหมด", BASE, null],
      ["เงินเข้า", `${BASE}?dir=in`, null],
      ["เงินออก", `${BASE}?dir=out&category=food`, "true"],
    ]);
    expect(screen.getByRole("button", { name: "หมวด: อาหาร เปลี่ยนตัวกรอง" })).toBeTruthy();
  });

  it("choosing a category drops a เงินเข้า filter that could never match", () => {
    render(<PoolLogFilterBar basePath={BASE} filters={{ dir: "in" }} options={stage2} />);
    fireEvent.click(screen.getByRole("button", { name: "หมวด" }));
    const sheet = screen.getByRole("dialog", { name: "กรองตามหมวด" });
    expect(within(sheet).getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["ทุกหมวด", `${BASE}?dir=in`],
      ["อาหาร", `${BASE}?category=food`],
      ["ที่พัก", `${BASE}?category=stay`],
    ]);
  });
});

describe("PoolLogSearch", () => {
  it("is a GET form to the Pool log that carries the other filters", () => {
    render(<PoolLogSearch basePath={BASE} filters={{ member: "m1", date: "2027-01-03", limit: 60 }} />);
    const form = screen.getByRole("search");
    // next/form: a GET (no method attribute) that navigates on the client when JavaScript runs (C-26).
    expect(form.getAttribute("method")).toBeNull();
    expect(form.getAttribute("action")).toBe(BASE);
    const hidden = [...form.querySelectorAll<HTMLInputElement>("input[type=hidden]")].map((i) => [i.name, i.value]);
    expect(hidden).toEqual([
      ["member", "m1"],
      ["date", "2027-01-03"],
    ]);
    expect(screen.getByRole("button", { name: "ค้นหา" }).getAttribute("type")).toBe("submit");
    expect(screen.queryByRole("link", { name: "ล้างคำค้น" })).toBeNull();
  });

  it("keeps the search text and offers to clear it", () => {
    render(<PoolLogSearch basePath={BASE} filters={{ q: "นุ่น", member: "m1" }} />);
    expect((screen.getByRole("searchbox", { name: "ค้นหาในบันทึกกองกลาง" }) as HTMLInputElement).value).toBe("นุ่น");
    expect(screen.getByRole("link", { name: "ล้างคำค้น" }).getAttribute("href")).toBe(`${BASE}?member=m1`);
  });
});
