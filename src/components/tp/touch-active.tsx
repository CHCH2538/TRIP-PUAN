"use client";

import { useEffect } from "react";

const noop = () => {};

/**
 * iOS web views (LINE's included) only apply `:active` once something listens for touch. One passive,
 * do-nothing listener on the document makes every pressed state in the app show on a phone (SUC-74).
 */
export function TouchActive() {
  useEffect(() => {
    document.addEventListener("touchstart", noop, { passive: true });
    return () => document.removeEventListener("touchstart", noop);
  }, []);
  return null;
}
