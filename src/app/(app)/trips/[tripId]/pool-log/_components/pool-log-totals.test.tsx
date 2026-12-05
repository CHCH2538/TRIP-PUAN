// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Satang } from "@/domain/money";
import { PoolLogTotals } from "./pool-log-totals";

afterEach(cleanup);

describe("PoolLogTotals", () => {
  it("draws each total with a left rule, not a boxed chip like the filters under it (SUC-74)", () => {
    const { container } = render(
      <PoolLogTotals totals={{ inSatang: 100_000 as Satang, outSatang: 40_000 as Satang, poolSatang: 60_000 as Satang, shortfallSatang: 0 as Satang }} />,
    );
    const cells = container.querySelectorAll("dl > div");
    expect(cells).toHaveLength(3);
    for (const cell of cells) {
      expect(cell.className).toContain("border-l-4");
      expect(cell.className).not.toContain("border-2");
    }
  });
});
