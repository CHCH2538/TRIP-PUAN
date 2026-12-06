import { describe, expect, it } from "vitest";
import { getStrings, type Strings } from "@/strings";
import { collectionName, hasOwnCollectionName } from "./collection-name";

const th = getStrings();
/** A stand-in English catalogue: only the default name matters here. */
const en = { ...th, collections: { ...th.collections, defaultName: "Collection {number}" } } as Strings;

describe("collectionName", () => {
  it("no name: the default, in the viewer's language", () => {
    expect(collectionName(null, 2, th)).toBe("เก็บเงินรอบที่ 2");
    expect(collectionName(null, 2, en)).toBe("Collection 2");
    expect(collectionName("  ", 2, en)).toBe("Collection 2");
  });

  it("a stored name that is exactly the Thai default for its number counts as the default", () => {
    expect(collectionName("เก็บเงินรอบที่ 3", 3, en)).toBe("Collection 3");
    expect(collectionName("เก็บเงินรอบที่ 3", 3, th)).toBe("เก็บเงินรอบที่ 3");
  });

  it("a name someone typed stays as typed, even one that looks like another round's default", () => {
    expect(collectionName("ค่าที่พัก", 1, en)).toBe("ค่าที่พัก");
    expect(collectionName("เก็บเงินรอบที่ 4", 3, en)).toBe("เก็บเงินรอบที่ 4");
  });
});

describe("hasOwnCollectionName", () => {
  it.each([
    [null, false],
    ["", false],
    ["เก็บเงินรอบที่ 1", false],
    ["ค่าที่พัก", true],
  ])("%j: %s", (name, own) => {
    expect(hasOwnCollectionName(name, 1)).toBe(own);
  });
});
