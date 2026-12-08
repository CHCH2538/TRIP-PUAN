import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * SUC-30: the browser gets Thai in the bundle and any other language from the server, through
 * StringsProvider. So no module a "use client" file can reach may import `src/strings/index.ts`, which
 * holds every catalogue, nor a catalogue other than Thai. Client code takes `format` from
 * `@/strings/format`, a Thai default from `@/strings/th`, and the reader's text from `useStrings()`.
 *
 * A static walk of the import graph, re-exports included, type-only imports and "use server" modules'
 * imports left out. `src/app/dev/` is the design preview, which shows both languages on purpose.
 */

const SRC = resolve(__dirname, "..");
const INDEX = join(SRC, "strings", "index.ts");
const OTHER_CATALOGUES = join(SRC, "strings", "en");
/**
 * SUC-108: the whole Thai catalogue is no longer in every page. A client module imports the Thai areas it
 * reads (`@/strings/th/<area>`) and reads them with `useText(area, thai)`, so each page carries only its
 * own text. These modules hold every Thai area at once.
 */
const WHOLE_THAI = [join(SRC, "strings", "th", "index.ts"), join(SRC, "strings", "thai.ts"), join(SRC, "strings", "use-strings.ts")];
/** Known exceptions, each with its reason. None now. */
const KNOWN = new Set<string>();

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Runtime imports and re-exports: `import type`, `export type` and all-`type` specifier lists are skipped. */
const EDGE = /^(import|export)\s+(?!type\s)([^;]*?)\s+from\s+"([^"]+)";/gms;
const SIDE_EFFECT = /^import\s+"([^"]+)";/gm;

function runtimeSpecifiers(text: string): string[] {
  const specs: string[] = [];
  for (const [, , clause, spec] of text.matchAll(EDGE)) {
    const named = /^\{([\s\S]*)\}$/.exec(clause!.trim());
    if (named && named[1]!.split(",").every((part) => !part.trim() || part.trim().startsWith("type "))) continue;
    specs.push(spec!);
  }
  for (const [, spec] of text.matchAll(SIDE_EFFECT)) specs.push(spec!);
  return specs;
}

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx"), base]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Each forbidden module a client file reaches, with the chain that reaches it. */
function clientPathsTo(isForbidden: (path: string) => boolean, files: string[]): string[] {
  const roots = files.filter((f) => !f.includes(`${join("src", "app", "dev")}/`) && /^"use client";/m.test(readFileSync(f, "utf8")));
  const parent = new Map<string, string | null>(roots.map((r) => [r, null]));
  const queue = [...roots];
  const found: string[] = [];
  while (queue.length) {
    const file = queue.shift()!;
    if (isForbidden(file)) {
      const chain: string[] = [];
      for (let at: string | null | undefined = file; at; at = parent.get(at)) chain.unshift(relative(SRC, at));
      found.push(chain.join(" → "));
      continue;
    }
    if (KNOWN.has(file)) continue;
    const text = readFileSync(file, "utf8");
    // A "use server" module reaches the browser as a reference to the action, never its imports.
    if (parent.get(file) && /^"use server";/m.test(text)) continue;
    for (const spec of runtimeSpecifiers(text)) {
      const next = resolveImport(file, spec);
      if (next && !parent.has(next)) {
        parent.set(next, file);
        queue.push(next);
      }
    }
  }
  return found;
}

const forbidden = (path: string) => path === INDEX || path.startsWith(`${OTHER_CATALOGUES}/`);

describe("what the browser bundle holds (SUC-30)", () => {
  it("no client module reaches every catalogue through src/strings/index.ts", () => {
    expect(clientPathsTo(forbidden, sourceFiles(SRC))).toEqual([]);
  });

  it("no client module reaches the whole Thai catalogue (SUC-108)", () => {
    const paths = clientPathsTo((p) => WHOLE_THAI.includes(p), sourceFiles(SRC));
    expect(paths).toEqual([]);
  });

  it("the check finds such a path when there is one", () => {
    // Pretend a module every client tree uses is forbidden: the walk must report it.
    const use = join(SRC, "strings", "text.ts");
    expect(clientPathsTo((p) => p === use, sourceFiles(SRC)).length).toBeGreaterThan(0);
  });
});
