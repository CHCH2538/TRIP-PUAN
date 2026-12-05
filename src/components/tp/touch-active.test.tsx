// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TouchActive } from "./touch-active";

afterEach(cleanup);

describe("TouchActive", () => {
  it("listens for touchstart on the document so :active shows on iOS, and lets go on unmount (SUC-74)", () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const { unmount, container } = render(<TouchActive />);
    expect(container.innerHTML).toBe("");
    const call = add.mock.calls.find(([type]) => type === "touchstart");
    expect(call).toBeDefined();
    expect(call![2]).toEqual({ passive: true });
    unmount();
    expect(remove.mock.calls.some(([type, fn]) => type === "touchstart" && fn === call![1])).toBe(true);
  });
});
