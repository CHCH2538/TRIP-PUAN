"use client";

// The S10 celebration plays once per phone for each confirmed Slip, remembered in localStorage by
// slipId. No server flag (designer-lead decision). After that, a revisit shows the end frame.
import { useSyncExternalStore } from "react";
import { Celebration } from "@/components/tp/celebration";
import { cn } from "@/lib/utils";

type Mode = "unknown" | "play" | "still";

const STORAGE_PREFIX = "tp:slip-celebrated:";

// Decided once per page load, so a re-render never flips a playing celebration to still.
const decided = new Map<string, Mode>();

function decide(slipId: string): Mode {
  const known = decided.get(slipId);
  if (known) return known;
  let mode: Mode = "play";
  try {
    const key = STORAGE_PREFIX + slipId;
    if (window.localStorage.getItem(key)) mode = "still";
    else window.localStorage.setItem(key, "1");
  } catch {
    // Storage blocked (private mode): play it, we just can't remember.
  }
  decided.set(slipId, mode);
  return mode;
}

const subscribe = () => () => {};

export function CelebrateOnce({ slipId, stamp, className }: { slipId: string; stamp?: string; className?: string }) {
  const mode = useSyncExternalStore<Mode>(
    subscribe,
    () => decide(slipId),
    () => "unknown",
  );
  // Until the browser knows, hold the space without showing a frame that would then jump.
  return (
    <Celebration
      key={mode}
      stamp={stamp}
      still={mode !== "play"}
      className={cn(mode === "unknown" && "invisible", className)}
    />
  );
}

/** Tests and the preview only: forget what this page load decided. */
export function resetCelebrateOnce() {
  decided.clear();
}
