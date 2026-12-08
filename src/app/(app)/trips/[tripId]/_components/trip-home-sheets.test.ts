import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, path), "utf8");
/** Static, non-type imports of a file: what a page's first load always carries. */
const staticImports = (source: string) =>
  [...source.matchAll(/^import\s+(?!type\s)[^;]*?from\s+"([^"]+)";/gms)].map((m) => m[1]);

describe("Trip home loads sheet code only when a sheet is open (SUC-107)", () => {
  it("the page reaches its URL-step sheets only through the lazy module", () => {
    const page = staticImports(read("../page.tsx"));
    expect(page).toContain("./_components/trip-home-sheets");
    for (const sheet of ["./_components/add-expense-sheet", "./_components/close-trip-sheet", "@/components/tp/sheet"]) {
      expect(page).not.toContain(sheet);
    }
  });

  it("the lazy module imports the sheets dynamically, never statically", () => {
    const source = read("trip-home-sheets.tsx");
    expect(staticImports(source)).toEqual(["next/dynamic"]);
    expect(source).toContain('import("./add-expense-sheet")');
    expect(source).toContain('import("./close-trip-sheet")');
  });

  it("what the page always renders (the close section, the account row) carries no Sheet", () => {
    for (const file of ["close-trip.tsx", "../../_components/my-promptpay-row.tsx"]) {
      expect(staticImports(read(file))).not.toContain("@/components/tp/sheet");
    }
  });
});
