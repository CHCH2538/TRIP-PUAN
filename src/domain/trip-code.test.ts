import { describe, expect, it } from "vitest";
import { followDestination, isTripCode, suggestTripCode, tripCodeAirport } from "./trip-code";

describe("isTripCode", () => {
  it("is exactly three letters A–Z", () => {
    expect(isTripCode("BOM")).toBe(true);
    expect(isTripCode("bom")).toBe(false);
    expect(isTripCode("BO")).toBe(false);
    expect(isTripCode("BOMB")).toBe(false);
    expect(isTripCode("B0M")).toBe(false);
    expect(isTripCode("ÉTÉ")).toBe(false);
  });
});

describe("suggestTripCode", () => {
  it("suggests the main airport for a city, in English or Thai", () => {
    expect(suggestTripCode("Mumbai")).toBe("BOM");
    expect(suggestTripCode("มุมไบ")).toBe("BOM");
    expect(suggestTripCode("โตเกียว")).toBe("HND");
    expect(suggestTripCode("Chiang Mai")).toBe("CNX");
    expect(suggestTripCode("เชียงใหม่")).toBe("CNX");
    expect(suggestTripCode("Phnom Penh")).toBe("KTI");
  });

  it("finds the place inside a longer destination", () => {
    expect(suggestTripCode("Tokyo, Japan")).toBe("HND");
    expect(suggestTripCode("ทริปโอซาก้า เกียวโต")).toBe("KIX");
    expect(suggestTripCode("  SEOUL  ")).toBe("ICN");
  });

  it("prefers the longest matching name", () => {
    expect(suggestTripCode("Chiang Rai")).toBe("CEI");
    expect(suggestTripCode("เชียงราย")).toBe("CEI");
  });

  it("a country never beats a city in the same text (SUC-68)", () => {
    expect(suggestTripCode("Munich, Germany")).toBe("MUC");
    expect(suggestTripCode("มิวนิก เยอรมนี")).toBe("MUC");
    expect(suggestTripCode("Germany, Munich")).toBe("MUC");
    expect(suggestTripCode("Geneva, Switzerland")).toBe("GVA");
    expect(suggestTripCode("Osaka, Japan")).toBe("KIX");
    expect(suggestTripCode("Busan Korea")).toBe("PUS");
    expect(suggestTripCode("ปูซาน เกาหลี")).toBe("PUS");
    expect(suggestTripCode("Milan, Italy")).toBe("MXP");
    expect(suggestTripCode("Melbourne, Australia")).toBe("MEL");
    expect(suggestTripCode("Queenstown, New Zealand")).toBe("ZQN");
    expect(suggestTripCode("Penang, Malaysia")).toBe("PEN");
    expect(suggestTripCode("Lapland, Finland")).toBe("RVN");
  });

  it("a country on its own, or with its own city, keeps its code", () => {
    expect(suggestTripCode("Germany")).toBe("BER");
    expect(suggestTripCode("เยอรมนี")).toBe("BER");
    expect(suggestTripCode("Japan")).toBe("HND");
    expect(suggestTripCode("Tokyo, Japan")).toBe("HND");
    expect(suggestTripCode("Berlin, Germany")).toBe("BER");
    expect(suggestTripCode("Thailand")).toBe("THA");
  });

  it("with two cities in the text, the longer name wins, then the one listed first", () => {
    expect(suggestTripCode("Munich and Frankfurt")).toBe("FRA");
    expect(suggestTripCode("Tokyo to Osaka")).toBe("HND");
  });

  it("matches English names on word boundaries only", () => {
    // "goa" must not match inside "Chicago"
    expect(suggestTripCode("Chicago")).toBe("ORD");
  });

  it("falls back to the first three Latin letters of an unknown place", () => {
    expect(suggestTripCode("Zermatt")).toBe("ZER");
    expect(suggestTripCode("St. Ives")).toBe("STI");
  });

  it("returns null when there is nothing to suggest", () => {
    expect(suggestTripCode("")).toBeNull();
    expect(suggestTripCode("บ้านยาย")).toBeNull();
    expect(suggestTripCode("Xi")).toBeNull();
  });
});

describe("tripCodeAirport", () => {
  it("names the airport behind the suggestion and the city it serves, in Thai", () => {
    expect(tripCodeAirport("Tokyo, Japan")).toEqual({ airport: "ฮาเนดะ", city: "โตเกียว" });
    expect(tripCodeAirport("ญี่ปุ่น")).toEqual({ airport: "ฮาเนดะ", city: "โตเกียว" });
    expect(tripCodeAirport("Kyoto")).toEqual({ airport: "คันไซ", city: "โอซากะ" });
    expect(tripCodeAirport("กรุงเทพ")).toEqual({ airport: "สุวรรณภูมิ", city: "กรุงเทพ" });
  });

  it("uses the city's name when the airport has no other name", () => {
    expect(tripCodeAirport("Chiang Mai")).toEqual({ airport: "เชียงใหม่", city: "เชียงใหม่" });
    // The Thai name is shown, never an accented Latin spelling.
    expect(tripCodeAirport("Tromsø")).toEqual({ airport: "ทรอมโซ", city: "ทรอมโซ" });
    expect(tripCodeAirport("Nagoya")).toEqual({ airport: "ชูบุ", city: "นาโงยะ" });
  });

  it("in English: the airport's English name and the city's, never Thai (SUC-30)", () => {
    expect(tripCodeAirport("โตเกียว", "en")).toEqual({ airport: "Haneda", city: "Tokyo" });
    expect(tripCodeAirport("Kyoto", "en")).toEqual({ airport: "Kansai", city: "Osaka" });
    expect(tripCodeAirport("กรุงเทพ", "en")).toEqual({ airport: "Suvarnabhumi", city: "Bangkok" });
    expect(tripCodeAirport("เชียงใหม่", "en")).toEqual({ airport: "Chiang Mai", city: "Chiang Mai" });
    expect(tripCodeAirport("Zermatt", "en")).toBeNull();
    for (const place of ["Mumbai", "Seoul", "Paris", "New York", "Maldives", "Bhutan", "Nagoya", "Pattaya"]) {
      const named = tripCodeAirport(place, "en");
      expect(named?.airport).not.toMatch(/[ก-๙]/);
      expect(named?.city).toMatch(/^[A-Z]/);
    }
  });

  it("is null when the code is not from an airport", () => {
    expect(tripCodeAirport("Zermatt")).toBeNull();
    expect(tripCodeAirport("")).toBeNull();
  });

  it("names a Thai airport and city for every place it knows", () => {
    for (const place of ["Mumbai", "Seoul", "Paris", "New York", "Maldives", "Bhutan"]) {
      const named = tripCodeAirport(place);
      expect(named?.airport).toMatch(/[ก-๙]/);
      expect(named?.city).toMatch(/[ก-๙]/);
    }
  });
});

describe("followDestination", () => {
  it("follows the destination while the creator has not typed a code", () => {
    expect(followDestination({ code: "", typed: false }, "Mumbai")).toEqual({ code: "BOM", typed: false });
    expect(followDestination({ code: "BOM", typed: false }, "Seoul")).toEqual({ code: "ICN", typed: false });
  });

  it("keeps a typed code when the destination changes", () => {
    expect(followDestination({ code: "PUA", typed: true }, "Seoul")).toEqual({ code: "PUA", typed: true });
  });

  it("keeps the last code when nothing can be suggested", () => {
    expect(followDestination({ code: "BOM", typed: false }, "บ้านยาย")).toEqual({ code: "BOM", typed: false });
  });
});
