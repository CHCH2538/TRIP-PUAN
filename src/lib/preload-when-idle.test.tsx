// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePreloadWhenIdle } from "./preload-when-idle";

afterEach(() => vi.useRealTimers());

describe("usePreloadWhenIdle (SUC-107)", () => {
  it("fetches nothing during the first load, then every loader once the browser is idle", () => {
    vi.useFakeTimers();
    const a = vi.fn(async () => ({}));
    const b = vi.fn(async () => {
      throw new Error("offline");
    });
    const loaders = [a, b];
    renderHook(() => usePreloadWhenIdle(loaders));
    expect(a).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("fetches nothing if the screen is gone before the browser is idle", () => {
    vi.useFakeTimers();
    const a = vi.fn(async () => ({}));
    const loaders = [a];
    const { unmount } = renderHook(() => usePreloadWhenIdle(loaders));
    unmount();
    vi.runAllTimers();
    expect(a).not.toHaveBeenCalled();
  });
});
