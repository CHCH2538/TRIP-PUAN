// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { shuffleLook } from "./look-draft";
import { LookPicker } from "./look-picker";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);

describe("LookPicker", () => {
  it("captions the preview tile so it is not taken for a Trip you can open (SUC-74)", () => {
    render(
      <LookPicker
        value={{ ...shuffleLook(() => 0), code: "TYO", typed: false }}
        onChange={vi.fn()}
        destination="โตเกียว"
        preview={{ name: "ทริปโตเกียว", meta: "1 คน" }}
      />,
    );
    const caption = screen.getByText("ตัวอย่าง");
    expect(caption.closest("[aria-hidden='true']")).toBeNull();
  });
});
