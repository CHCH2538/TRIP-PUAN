import { describe, expect, it } from "vitest";
import { POOL_LOG_LIMIT, isFiltered, poolLogHref, poolLogMoreHref, readPoolLogFilters } from "./pool-log-href";

const BASE = "/trips/t1/pool-log";

describe("readPoolLogFilters", () => {
  it("returns no filters for no params", () => {
    expect(readPoolLogFilters({})).toEqual({});
  });

  it("trims q, drops it when blank, and cuts it at 50 characters", () => {
    expect(readPoolLogFilters({ q: "  นุ่น  " })).toEqual({ q: "นุ่น" });
    expect(readPoolLogFilters({ q: "   " })).toEqual({});
    expect(readPoolLogFilters({ q: "ก".repeat(80) }).q).toHaveLength(50);
  });

  it("normalises q to NFC", () => {
    const decomposed = "é";
    expect(readPoolLogFilters({ q: decomposed }).q).toBe("é");
  });

  it("keeps ids that look like ids and drops the rest", () => {
    expect(readPoolLogFilters({ member: "m_1", collection: "c-2" })).toEqual({ member: "m_1", collection: "c-2" });
    expect(readPoolLogFilters({ member: "<script>", collection: "" })).toEqual({});
  });

  it("keeps dir as in or out, and a category id", () => {
    expect(readPoolLogFilters({ dir: "out", category: "food" })).toEqual({ dir: "out", category: "food" });
    expect(readPoolLogFilters({ dir: "sideways", category: "a b" })).toEqual({});
  });

  it("counts dir and category as filters, in a stable order", () => {
    expect(isFiltered({ dir: "in" })).toBe(true);
    expect(isFiltered({ category: "food" })).toBe(true);
    expect(poolLogHref(BASE, { date: "2027-04-04", category: "food", dir: "out", q: "ราเมน" })).toBe(
      `${BASE}?q=%E0%B8%A3%E0%B8%B2%E0%B9%80%E0%B8%A1%E0%B8%99&dir=out&category=food&date=2027-04-04`,
    );
  });

  it("keeps a digest window's day (SUC-84): a real calendar day only, a filter that paging keeps", () => {
    expect(readPoolLogFilters({ window: "2027-01-15" })).toEqual({ window: "2027-01-15" });
    expect(readPoolLogFilters({ window: "2027-02-30" })).toEqual({});
    expect(isFiltered({ window: "2027-01-15" })).toBe(true);
    expect(poolLogHref(BASE, { window: "2027-01-15", limit: 60 })).toBe(`${BASE}?window=2027-01-15&limit=60`);
    expect(poolLogMoreHref(BASE, { window: "2027-01-15" })).toBe(`${BASE}?window=2027-01-15&limit=60`);
  });

  it("keeps a real calendar day only", () => {
    expect(readPoolLogFilters({ date: "2027-01-15" })).toEqual({ date: "2027-01-15" });
    expect(readPoolLogFilters({ date: "2027-02-30" })).toEqual({});
    expect(readPoolLogFilters({ date: "15/01/2027" })).toEqual({});
  });

  it("clamps limit to 30–300 and leaves out the default", () => {
    expect(readPoolLogFilters({ limit: "60" })).toEqual({ limit: 60 });
    expect(readPoolLogFilters({ limit: "9999" })).toEqual({ limit: POOL_LOG_LIMIT.max });
    expect(readPoolLogFilters({ limit: "5" })).toEqual({});
    expect(readPoolLogFilters({ limit: "30" })).toEqual({});
    expect(readPoolLogFilters({ limit: "-1" })).toEqual({});
    expect(readPoolLogFilters({ limit: "abc" })).toEqual({});
  });

  it("takes the first value of a repeated param", () => {
    expect(readPoolLogFilters({ member: ["m1", "m2"] })).toEqual({ member: "m1" });
  });
});

describe("isFiltered", () => {
  it("is true for search or any filter, not for paging", () => {
    expect(isFiltered({})).toBe(false);
    expect(isFiltered({ limit: 60 })).toBe(false);
    expect(isFiltered({ q: "x" })).toBe(true);
    expect(isFiltered({ date: "2027-01-15" })).toBe(true);
  });
});

describe("poolLogHref", () => {
  it("is the base path with no filters", () => {
    expect(poolLogHref(BASE, {})).toBe(BASE);
  });

  it("writes params in a fixed order and encodes Thai", () => {
    expect(poolLogHref(BASE, { date: "2027-01-15", member: "m1", q: "นุ่น" })).toBe(
      `${BASE}?q=%E0%B8%99%E0%B8%B8%E0%B9%88%E0%B8%99&member=m1&date=2027-01-15`,
    );
  });

  it("sets and clears keys with a patch", () => {
    expect(poolLogHref(BASE, { member: "m1", collection: "c1", limit: 90 }, { member: undefined, limit: undefined })).toBe(
      `${BASE}?collection=c1`,
    );
  });

  it("leaves out the default limit", () => {
    expect(poolLogHref(BASE, { limit: 30 })).toBe(BASE);
  });
});

describe("poolLogMoreHref", () => {
  it("adds 30 and keeps the filters", () => {
    expect(poolLogMoreHref(BASE, { member: "m1" })).toBe(`${BASE}?member=m1&limit=60`);
    expect(poolLogMoreHref(BASE, { limit: 60 })).toBe(`${BASE}?limit=90`);
  });

  it("stops at 300", () => {
    expect(poolLogMoreHref(BASE, { limit: 300 })).toBe(`${BASE}?limit=300`);
  });
});
