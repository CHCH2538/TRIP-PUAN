// How much JavaScript each page makes the browser download on first load (SUC-107).
//
// Run after `next build`:
//   node scripts/route-js-size.mjs          prints a table
//   node scripts/route-js-size.mjs --check  also fails if a route is over its budget
//
// A route's first load = the framework files every page loads (rootMainFiles) + every JS file its
// layouts, page, loading and error files need (entryJSFiles in its client reference manifest).
// Sizes are compressed the way Vercel serves them (Brotli), with gzip alongside.
// The legacy-browser polyfill file is left out: modern browsers never download it.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const NEXT_DIR = ".next";
const BUDGET_FILE = "scripts/route-js-budget.json";
const check = process.argv.includes("--check");

if (!existsSync(join(NEXT_DIR, "BUILD_ID"))) {
  console.error("No build in .next. Run `next build` first.");
  process.exit(1);
}

const buildManifest = JSON.parse(readFileSync(join(NEXT_DIR, "build-manifest.json"), "utf8"));
const rootFiles = buildManifest.rootMainFiles ?? [];

function findManifests(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...findManifests(path));
    else if (name === "page_client-reference-manifest.js") found.push(path);
  }
  return found;
}

function readManifest(path) {
  const sandbox = { __RSC_MANIFEST: {} };
  new Function("globalThis", "self", readFileSync(path, "utf8"))(sandbox, sandbox);
  return Object.values(sandbox.__RSC_MANIFEST)[0];
}

const sizeCache = new Map();
function sizeOf(file) {
  if (!sizeCache.has(file)) {
    const bytes = readFileSync(join(NEXT_DIR, file));
    sizeCache.set(file, {
      br: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
      gzip: gzipSync(bytes, { level: 9 }).length,
    });
  }
  return sizeCache.get(file);
}

const appDir = join(NEXT_DIR, "server", "app");
const routes = findManifests(appDir)
  .map((path) => {
    const route = "/" + relative(appDir, path).split(sep).slice(0, -1).join("/");
    const manifest = readManifest(path);
    const files = new Set(rootFiles);
    for (const list of Object.values(manifest.entryJSFiles ?? {})) for (const file of list) files.add(file);
    let br = 0;
    let gzip = 0;
    for (const file of files) {
      const size = sizeOf(file);
      br += size.br;
      gzip += size.gzip;
    }
    return { route, files: files.size, br, gzip };
  })
  .filter((r) => !r.route.startsWith("/dev/") && !r.route.startsWith("/_"))
  .sort((a, b) => a.route.localeCompare(b.route));

const kb = (n) => (n / 1024).toFixed(1);
const budget = existsSync(BUDGET_FILE) ? JSON.parse(readFileSync(BUDGET_FILE, "utf8")).brotliKB : {};

console.log("| Route | Files | Brotli KB | gzip KB | Budget KB |");
console.log("| --- | ---: | ---: | ---: | ---: |");
for (const r of routes) {
  console.log(`| ${r.route} | ${r.files} | ${kb(r.br)} | ${kb(r.gzip)} | ${budget[r.route] ?? "-"} |`);
}

if (check) {
  const over = routes.filter((r) => budget[r.route] !== undefined && r.br / 1024 > budget[r.route]);
  const missing = Object.keys(budget).filter((route) => !routes.some((r) => r.route === route));
  for (const r of over) console.error(`Over budget: ${r.route} is ${kb(r.br)} KB, budget ${budget[r.route]} KB.`);
  for (const route of missing) console.error(`Budget names ${route}, but the build has no such page.`);
  if (over.length || missing.length) process.exit(1);
  console.log("Every budgeted route is within its budget.");
}
