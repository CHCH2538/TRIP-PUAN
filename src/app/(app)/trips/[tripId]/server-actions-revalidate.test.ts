import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// SUC-63 item 5: the Trip home stays in the browser for a short while (page.tsx unstable_dynamicStaleTime).
// That is safe only because a Server Action that changes the Trip tells the browser to drop it:
// revalidatePath or refresh() clears every kept page. A Trip action file without either would let the
// Trip home show the old figures after this person's own change.
const TRIP = dirname(fileURLToPath(import.meta.url));

function actionFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return actionFiles(path);
    if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) return [];
    return /^\s*["']use server["']/.test(readFileSync(path, "utf8")) ? [path] : [];
  });
}

const files = actionFiles(TRIP).map((path) => relative(TRIP, path));

describe("Server Actions under the Trip", () => {
  it("finds them", () => {
    expect(files).toContain("members/actions.ts");
    expect(files.length).toBeGreaterThan(10);
  });

  it.each(files)("%s clears the kept pages after a change", (file) => {
    expect(readFileSync(join(TRIP, file), "utf8")).toMatch(/\b(revalidatePath|refresh)\(/);
  });
});
