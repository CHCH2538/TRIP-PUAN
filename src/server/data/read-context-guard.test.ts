import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * SUC-65: getReadContext keeps each read for the whole request, and keeps a row that isn't there (a 404)
 * like any answer (dedupe-reads.ts). A write on that database forgets every kept read, but a write through
 * another client (getDataContext, tablesDb(), runMutation, runAction) can't. So, in one request:
 * - only pages and layouts read through getReadContext;
 * - such a file never writes, or opens a second client, itself;
 * - a Server Action or a route handler never reads through it (an action's page re-render shares its request).
 * A static check of the imports: a page that reaches a write some other way still needs review.
 */

const SRC = resolve(__dirname, "../..");
/** Where getReadContext and dedupeReads are made. */
const HOME = new Set(["server/data/index.ts", "server/data/dedupe-reads.ts"]);
/** Anything that writes, or opens a database client of its own. */
const SECOND_CLIENT = ["getDataContext", "tablesDb", "runMutation", "runAction"];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** The names a file takes in through runtime imports (type-only ones skipped). */
function importedNames(text: string): string[] {
  const names: string[] = [];
  for (const [, clause] of text.matchAll(/^import\s+(?!type\s)([^;]*?)\s+from\s+"[^"]+";/gms)) {
    const named = /\{([\s\S]*)\}/.exec(clause!);
    if (!named) continue;
    for (const part of named[1]!.split(",")) {
      const spec = part.trim();
      if (!spec || spec.startsWith("type ")) continue;
      names.push(spec.split(/\s+as\s+/)[0]!.trim());
    }
  }
  return names;
}

const files = sourceFiles(SRC).map((path) => {
  const text = readFileSync(path, "utf8");
  return { path: relative(SRC, path), text, names: importedNames(text) };
});
const readers = files.filter((f) => !HOME.has(f.path) && f.names.includes("getReadContext"));

describe("getReadContext stays on pages that only read (SUC-65)", () => {
  it("finds the pages that use it, so the checks below look at something", () => {
    expect(readers.map((f) => f.path)).toContain("app/(app)/trips/[tripId]/page.tsx");
  });

  it("only pages and layouts read through it", () => {
    expect(readers.filter((f) => !/\/(page|layout)\.tsx$/.test(f.path)).map((f) => f.path)).toEqual([]);
  });

  it("a page or layout that reads through it never writes or opens another client itself", () => {
    const mixed = readers
      .map((f) => ({ path: f.path, also: f.names.filter((n) => SECOND_CLIENT.includes(n)) }))
      .filter((f) => f.also.length > 0);
    expect(mixed).toEqual([]);
  });

  it("no Server Action or route handler reads through it", () => {
    const actions = readers.filter((f) => /^\s*["']use server["']/.test(f.text) || /\/route\.ts$/.test(f.path));
    expect(actions.map((f) => f.path)).toEqual([]);
  });
});
