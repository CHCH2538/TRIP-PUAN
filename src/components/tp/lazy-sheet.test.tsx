// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StringsProvider } from "@/strings/client";
import { LazySheet } from "./lazy-sheet";

describe("LazySheet (SUC-107)", () => {
  it("keeps the Sheet's code out of the file a page loads: only a dynamic import reaches it", () => {
    const source = readFileSync(resolve(__dirname, "lazy-sheet.tsx"), "utf8");
    expect(source).not.toMatch(/^import[^;]*from "\.\/sheet"/m);
    expect(source).not.toMatch(/^import[^;]*from "(vaul|@\/components\/ui\/drawer)"/m);
    expect(source).toContain('import("./sheet")');
  });

  it("renders the same open Sheet once its code has loaded", async () => {
    render(
      <StringsProvider locale="th">
        <LazySheet open title="ชื่อชีต">
          <p>เนื้อหา</p>
        </LazySheet>
      </StringsProvider>,
    );
    await waitFor(() => expect(screen.getByRole("dialog", { name: "ชื่อชีต" })).toBeTruthy());
    expect(screen.getByText("เนื้อหา")).toBeTruthy();
  });
});
