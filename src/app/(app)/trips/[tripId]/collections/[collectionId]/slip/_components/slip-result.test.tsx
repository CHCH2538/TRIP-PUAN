// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SlipThumb } from "./slip-result";
import { safeSlipSrc } from "./safe-slip-src";

afterEach(cleanup);

describe("safeSlipSrc", () => {
  it.each([
    ["blob:http://localhost:3000/6f1c2b9e-4a7d-4c1e-9b1a-2f8d3c4e5a6b", "blob:http://localhost:3000/6f1c2b9e-4a7d-4c1e-9b1a-2f8d3c4e5a6b"],
    ["/api/x", "/api/x"],
    ["/api/trips/t1/slips/s1/image", "/api/trips/t1/slips/s1/image"],
    ["/api/trips/t1/slips/s1/image?v=2", "/api/trips/t1/slips/s1/image?v=2"],
    ["/api/trips/t1/../t1/slips/s1/image#top", "/api/trips/t1/slips/s1/image"],
  ])("allows %s as %s", (src, expected) => {
    expect(safeSlipSrc(src)).toBe(expected);
  });

  it.each([
    "//evil.example/x",
    " //evil.example",
    "/\\evil.example/x",
    "/\t/evil.example/x",
    "/\n/evil.example/x",
    "/\r/evil.example/x",
    "/.//evil.example/x",
    "/%2e//evil.example/x",
    "/a/..//evil.example/x",
    "javascript:alert(1)",
    "https://evil.example/x",
    "http://localhost:3000/api/x",
    "https://slip.invalid/api/x",
    "data:image/svg+xml,<svg onload=alert(1)>",
    "api/x",
    "",
  ])("refuses %j", (src) => {
    expect(safeSlipSrc(src)).toBeNull();
  });
});

describe("SlipThumb", () => {
  it("renders the image for an allowed source", () => {
    render(<SlipThumb src="/api/trips/t1/slips/s1/image" alt="สลิปที่ส่ง" />);
    expect(screen.getByRole("img", { name: "สลิปที่ส่ง" }).getAttribute("src")).toBe("/api/trips/t1/slips/s1/image");
  });

  it("renders nothing for any other source", () => {
    const { container } = render(<SlipThumb src="javascript:alert(1)" alt="สลิปที่ส่ง" />);
    expect(container.innerHTML).toBe("");
  });
});
