import { existsSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// SUC-63 item 4: a screen under the Trip without its own loading.tsx falls back to the nearest one
// above it. For every screen that was the Trip home's (hero and Collections), shown for seconds before
// an unrelated screen such as the receiving-account change. Each screen must stop at its own.
const TRIP = dirname(fileURLToPath(import.meta.url));

function pageDirs(dir: string): string[] {
  const here = existsSync(join(dir, "page.tsx")) ? [dir] : [];
  const below = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
    .flatMap((entry) => pageDirs(join(dir, entry.name)));
  return [...here, ...below];
}

/** The loading.tsx Next.js shows for a page: its own folder's, else the nearest folder above. */
function nearestLoading(dir: string): string {
  for (let at = dir; at.startsWith(TRIP); at = dirname(at)) {
    if (existsSync(join(at, "loading.tsx"))) return relative(TRIP, at) || ".";
  }
  return "none";
}

const screens = pageDirs(TRIP)
  .filter((dir) => dir !== TRIP)
  .map((dir) => relative(TRIP, dir));

describe("loading screens under the Trip", () => {
  it("finds the Trip's screens", () => {
    expect(screens).toContain("promptpay");
    expect(screens.length).toBeGreaterThan(15);
  });

  it.each(screens)("%s does not fall back to the Trip home skeleton", (screen) => {
    expect(nearestLoading(join(TRIP, screen))).not.toBe(".");
  });
});
