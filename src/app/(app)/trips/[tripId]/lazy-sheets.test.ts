import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * SUC-107: these pages open their sheets from a step in the URL. Each reaches its sheets only through
 * its lazy module (next/dynamic), so the Sheet's code (vaul, Radix Dialog) loads only while one is open.
 */
const PAGES = [
  { page: "page.tsx", lazy: "_components/trip-home-sheets.tsx" },
  { page: "collections/[collectionId]/page.tsx", lazy: "collections/[collectionId]/_components/collection-sheets.tsx" },
  { page: "approvals/page.tsx", lazy: "approvals/_components/approval-sheets.tsx" },
  { page: "settings/page.tsx", lazy: "settings/_components/settings-sheets.tsx" },
];

const read = (path: string) => readFileSync(resolve(__dirname, path), "utf8");
/** Static, non-type imports of a file: what a page's first load always carries. */
const staticImports = (source: string) =>
  [...source.matchAll(/^import\s+(?!type\s)[^;]*?from\s+"([^"]+)";/gms)].map((m) => m[1]!);
const isSheet = (spec: string) => /-sheet$/.test(spec) || spec === "@/components/tp/sheet";

describe("pages load sheet code only while a sheet is open (SUC-107)", () => {
  it.each(PAGES)("$page imports no sheet directly, only its lazy module, and preloads it", ({ page, lazy }) => {
    const source = read(page);
    const imports = staticImports(source);
    expect(imports.filter(isSheet)).toEqual([]);
    const lazyFromPage = "./" + lazy.slice(page.length - "page.tsx".length).replace(/\.tsx$/, "");
    expect(imports).toContain(lazyFromPage);
    expect(source).toContain("<PreloadSheets />");
  });

  it.each(PAGES)("$lazy imports its sheets dynamically, never statically, and preloads each one", ({ lazy }) => {
    const source = read(lazy);
    expect(staticImports(source)).toEqual(["next/dynamic", "@/lib/preload-when-idle"]);
    const sheets = [...source.matchAll(/dynamic\(\(\) => import\("([^"]+-sheet)"\)/g)].map((m) => m[1]!);
    expect(sheets.length).toBeGreaterThan(0);
    const loaders = source.slice(source.indexOf("const loaders"));
    for (const sheet of sheets) expect(loaders).toContain(`() => import("${sheet}")`);
  });

  it("what the Trip home always renders (the close section, the account row) carries no Sheet", () => {
    for (const file of ["_components/close-trip.tsx", "../_components/my-promptpay-row.tsx"]) {
      expect(staticImports(read(file)).filter(isSheet)).toEqual([]);
    }
  });
});
