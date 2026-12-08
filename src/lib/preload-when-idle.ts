"use client";

import { useEffect } from "react";

/**
 * Fetches code a screen may need soon (a sheet's) once the browser is idle after the page loads, so
 * it stays out of the first load but a first tap doesn't wait for it (SUC-107). A failed fetch is
 * ignored: opening the sheet fetches it again.
 */
export function usePreloadWhenIdle(loaders: readonly (() => Promise<unknown>)[]) {
  useEffect(() => {
    const run = () => {
      for (const load of loaders) load().catch(() => {});
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(run, 1500);
    return () => window.clearTimeout(id);
  }, [loaders]);
}
