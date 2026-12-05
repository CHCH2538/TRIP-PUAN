import { describe, expect, it } from "vitest";
import list from "./airports.json";
import { highlightMatch, placeIndex, searchPlaces, type AirportList } from "./place-search";
import { PLACES } from "./trip-code";

// JSON rows type as plain arrays; the generator writes the AirportRow shape.
const airports = list as unknown as AirportList;
const index = placeIndex(airports);
const search = (query: string) => searchPlaces(index, query);
const codes = (query: string) => search(query).map((row) => row.code);

describe("searchPlaces", () => {
  it("finds an airport by its code", () => {
    expect(search("kix")[0]).toEqual({ code: "KIX", label: "Osaka, Japan", airport: "Kansai International Airport", thai: false });
    expect(codes("BKK")[0]).toBe("BKK");
  });

  it("shows Thai rows for Thai input, with the Thai names from the trip code table", () => {
    expect(search("โอซาก้า").slice(0, 2)).toEqual([
      { code: "KIX", label: "โอซาก้า, ญี่ปุ่น", airport: "คันไซ", thai: true },
      { code: "ITM", label: "โอซาก้า, ญี่ปุ่น", airport: "อิตามิ", thai: true },
    ]);
    expect(search("สุวรรณภูมิ")[0]).toMatchObject({ code: "BKK", label: "กรุงเทพ", airport: "สุวรรณภูมิ" });
  });

  it("shows English rows for English input", () => {
    expect(search("osaka")[0]).toMatchObject({ code: "KIX", label: "Osaka, Japan", thai: false });
    expect(search("singapore")[0]).toMatchObject({ code: "SIN", label: "Singapore" });
  });

  it("ignores case and Thai tone marks", () => {
    expect(codes("OSAKA")[0]).toBe("KIX");
    expect(codes("โอซากา")[0]).toBe("KIX");
    expect(codes("เชียงใหม")[0]).toBe("CNX");
  });

  it("treats commas and spaces the same and trims them", () => {
    expect(codes("Osaka,Japan")[0]).toBe("KIX");
    expect(codes("  osaka   japan ")[0]).toBe("KIX");
    expect(codes("โอซาก้า ญี่ปุ่น")[0]).toBe("KIX");
  });

  it("a city beats a country, as in the trip code rule", () => {
    expect(codes("Munich, Germany")[0]).toBe("MUC");
    expect(codes("มิวนิก เยอรมนี")[0]).toBe("MUC");
    // "Mal…" cities come before the airports of Malaysia or Malta.
    const plain = (label: string) => label.normalize("NFD").replace(/[̀-ͯ]/g, "");
    expect(search("mal").every((row) => plain(row.label).startsWith("Mal"))).toBe(true);
  });

  it("a country on its own lists its airports, the table's main one first", () => {
    expect(codes("germany")[0]).toBe("BER");
    expect(codes("ญี่ปุ่น")[0]).toBe("HND");
    expect(search("japan").every((row) => row.label.endsWith(", Japan"))).toBe(true);
  });

  it("the main airport comes first, then the city's other airports", () => {
    expect(codes("bangkok").slice(0, 2)).toEqual(["BKK", "DMK"]);
    expect(codes("กรุงเทพ").slice(0, 2)).toEqual(["BKK", "DMK"]);
    expect(codes("tokyo").slice(0, 2)).toEqual(["HND", "NRT"]);
    expect(codes("london")[0]).toBe("LHR");
  });

  it("a place the table knows beats an airport whose code happens to match", () => {
    expect(codes("goa")[0]).toBe("GOI");
  });

  it("shows at most 5 rows", () => {
    expect(search("a")).toHaveLength(5);
    expect(search("โอ")).toHaveLength(5);
  });

  it("finds nothing for an empty query or a place that is not on the list", () => {
    expect(search("")).toEqual([]);
    expect(search("  ,  ")).toEqual([]);
    expect(search("บ้านยายที่ชัยภูมิ")).toEqual([]);
  });

  it("finds every place in the trip code table, in Thai and in English", () => {
    const listed = new Set(airports.airports.map(([code]) => code));
    // Phrae's airport has no scheduled flights in the source, so the list leaves it out.
    expect(PLACES.map(([code]) => code).filter((code) => !listed.has(code))).toEqual(["PRH"]);
    for (const [code, names] of PLACES.filter(([code]) => listed.has(code))) {
      const thai = names.find((name) => /[ก-๙]/.test(name))!;
      const english = names.find((name) => !/[ก-๙]/.test(name))!;
      expect(codes(thai), thai).toContain(code);
      expect(codes(english), english).toContain(code);
    }
  });
});

describe("placeSearch ranking", () => {
  const small: AirportList = {
    countries: { XA: "Xland" },
    airports: [
      ["QQA", "Barcelonetta", "Barcelonetta Airport", "XA", 1],
      ["QQB", "Arcadia", "Arcadia Airport", "XA", 0],
    ],
  };

  it("a name starting with the text beats one that only contains it", () => {
    expect(searchPlaces(placeIndex(small), "arc").map((row) => row.code)).toEqual(["QQB", "QQA"]);
  });
});

describe("highlightMatch", () => {
  it("splits the label around the typed part", () => {
    expect(highlightMatch("โอซาก้า, ญี่ปุ่น", "โอ")).toEqual(["", "โอ", "ซาก้า, ญี่ปุ่น"]);
    expect(highlightMatch("Osaka, Japan", "JAPAN")).toEqual(["Osaka, ", "Japan", ""]);
    expect(highlightMatch("Malé, Maldives", "mal")).toEqual(["", "Mal", "é, Maldives"]);
    expect(highlightMatch("Malé, Maldives", "male")).toEqual(["", "Malé", ", Maldives"]);
  });

  it("keeps the label's own tone marks when the typed text has none", () => {
    expect(highlightMatch("โอซาก้า, ญี่ปุ่น", "โอซากา")).toEqual(["", "โอซาก้า", ", ญี่ปุ่น"]);
  });

  it("is null when the label does not hold the text", () => {
    expect(highlightMatch("Osaka, Japan", "kix")).toBeNull();
    expect(highlightMatch("Osaka, Japan", " ")).toBeNull();
  });
});
