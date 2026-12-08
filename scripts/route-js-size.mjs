// How much JavaScript each page makes the browser download on first load (SUC-107).
//
// Run after `next build`:
//   node scripts/route-js-size.mjs           prints a table
//   node scripts/route-js-size.mjs --check   also fails if a page is over its budget, or has none
//   node scripts/route-js-size.mjs --detail /trips/[tripId] /sign-in
//                                            lists the biggest modules those pages load
//
// The files per page come from Next's own build stats (.next/diagnostics/route-bundle-stats.json):
// the framework files every page loads plus the page's layouts, page, loading and error files.
// Sizes are compressed the way Vercel serves them (Brotli), with gzip alongside.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const NEXT_DIR = ".next";
const STATS_FILE = join(NEXT_DIR, "diagnostics", "route-bundle-stats.json");
const BUDGET_FILE = "scripts/route-js-budget.json";
const args = process.argv.slice(2);
const check = args.includes("--check");
const detailRoutes = args.includes("--detail") ? args.slice(args.indexOf("--detail") + 1).filter((a) => !a.startsWith("--")) : [];

if (!existsSync(STATS_FILE)) {
  console.error(`No ${STATS_FILE}. Run \`next build\` first.`);
  process.exit(1);
}

const sizeCache = new Map();
function sizeOf(file) {
  if (!sizeCache.has(file)) {
    const bytes = readFileSync(file);
    sizeCache.set(file, {
      br: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
      gzip: gzipSync(bytes, { level: 9 }).length,
    });
  }
  return sizeCache.get(file);
}

const routes = JSON.parse(readFileSync(STATS_FILE, "utf8"))
  .filter((r) => !r.route.startsWith("/dev") && !r.route.startsWith("/_"))
  .map((r) => {
    const files = [...new Set(r.firstLoadChunkPaths.filter((f) => f.endsWith(".js")))];
    let br = 0;
    let gzip = 0;
    for (const file of files) {
      br += sizeOf(file).br;
      gzip += sizeOf(file).gzip;
    }
    return { route: r.route, files, br, gzip };
  })
  .sort((a, b) => a.route.localeCompare(b.route));

const kb = (n) => (n / 1024).toFixed(1);
const budget = existsSync(BUDGET_FILE) ? JSON.parse(readFileSync(BUDGET_FILE, "utf8")).brotliKB : {};

console.log("| Page | Files | Brotli KB | gzip KB | Budget KB |");
console.log("| --- | ---: | ---: | ---: | ---: |");
for (const r of routes) {
  console.log(`| ${r.route} | ${r.files.length} | ${kb(r.br)} | ${kb(r.gzip)} | ${budget[r.route] ?? "-"} |`);
}

/** Client components by module id, from every page's client reference manifest. */
function clientModuleNames() {
  const names = new Map();
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name === "page_client-reference-manifest.js") {
        const sandbox = { __RSC_MANIFEST: {} };
        new Function("globalThis", "self", readFileSync(path, "utf8"))(sandbox, sandbox);
        for (const manifest of Object.values(sandbox.__RSC_MANIFEST)) {
          for (const [module, entry] of Object.entries(manifest.clientModules ?? {})) {
            names.set(String(entry.id), module.replace(/^\[project\]\//, "").replace(/ \[.*$/, ""));
          }
        }
      }
    }
  };
  walk(join(NEXT_DIR, "server", "app"));
  return names;
}

if (detailRoutes.length) {
  const names = clientModuleNames();
  for (const wanted of detailRoutes) {
    const r = routes.find((x) => x.route === wanted);
    if (!r) {
      console.log(`\nNo page ${wanted}.`);
      continue;
    }
    // A production chunk is a list of `id, factory` pairs; the text between two ids is one module.
    const modules = [];
    for (const file of r.files) {
      const text = readFileSync(file, "utf8");
      const starts = [...text.matchAll(/[,[](\d{2,6}),(?:[a-z]|\([a-z,]*\))=>/g)];
      starts.forEach((m, i) => {
        const body = text.slice(m.index, i + 1 < starts.length ? starts[i + 1].index : text.length);
        const hint = (body.match(/"[A-Za-z@/\-:_ ]{6,40}"/g) ?? []).filter((w) => w !== '"use strict"').slice(0, 4).join(" ");
        modules.push({ file: file.split("/").pop(), raw: body.length, name: names.get(m[1]) ?? hint });
      });
    }
    modules.sort((a, b) => b.raw - a.raw);
    console.log(`\n${r.route}: biggest modules (uncompressed KB, file, module or its first strings)`);
    for (const m of modules.slice(0, 25)) console.log(`  ${kb(m.raw).padStart(6)}  ${m.file}  ${m.name.slice(0, 120)}`);
  }
}

if (check) {
  const over = routes.filter((r) => budget[r.route] !== undefined && r.br / 1024 > budget[r.route]);
  const missing = Object.keys(budget).filter((route) => !routes.some((r) => r.route === route));
  const unbudgeted = routes.filter((r) => budget[r.route] === undefined);
  for (const r of over) console.error(`Over budget: ${r.route} is ${kb(r.br)} KB, budget ${budget[r.route]} KB.`);
  for (const route of missing) console.error(`Budget names ${route}, but the build has no such page.`);
  for (const r of unbudgeted) console.error(`No budget for ${r.route} (${kb(r.br)} KB): add one to ${BUDGET_FILE}.`);
  if (over.length || missing.length || unbudgeted.length) process.exit(1);
  console.log("Every budgeted page is within its budget.");
}
