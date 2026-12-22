// SUC-113 (ADR 0014): adds the five optional columns of no-pool Trips. By default a dry run: it only
// reads which are missing, and changes nothing. With --write it adds them.
//
//   node --env-file=.env.local scripts/add-no-pool-columns.mjs           (dry run)
//   node --env-file=.env.local scripts/add-no-pool-columns.mjs --write   (adds what is missing)
//
// Needs APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID and an APPWRITE_API_KEY with the columns read and write
// scopes. It only ever adds: no row, no other column, no table, index or permission is touched. Every
// column is optional with no default, so the rows there now stay as they are. Safe to run again.
// Prints names only, never the key.
import { Client, TablesDB } from "node-appwrite";
import { DATABASE_ID, SCHEMA } from "../src/server/data/schema.ts";

const ADDED = [
  ["trips", "moneyMode"],
  ["trips", "budgetType"],
  ["trips", "budgetSatang"],
  ["members", "budgetSatang"],
  ["side_expenses", "kind"],
];

const { APPWRITE_ENDPOINT: endpoint, APPWRITE_PROJECT_ID: project, APPWRITE_API_KEY: key } = process.env;
for (const [name, value] of Object.entries({ APPWRITE_ENDPOINT: endpoint, APPWRITE_PROJECT_ID: project, APPWRITE_API_KEY: key })) {
  if (!value) throw new Error(`Missing ${name}`);
}
const isWrite = process.argv.includes("--write");
const db = new TablesDB(new Client().setEndpoint(endpoint).setProject(project).setKey(key));

// What each column must be comes from the app's own schema, so the two can't differ.
const wanted = ADDED.map(([tableId, columnKey]) => {
  const column = SCHEMA.find((t) => t.id === tableId)?.columns.find((c) => c.key === columnKey);
  if (!column || column.required || !["enum", "integer"].includes(column.type)) throw new Error(`${tableId}.${columnKey} is not an optional column in the schema`);
  return { tableId, column };
});

const liveColumns = async (tableId) => new Map((await db.listColumns({ databaseId: DATABASE_ID, tableId })).columns.map((c) => [c.key, c]));

/** What is wrong with a column that is there already, or null. */
function mismatch(have, column) {
  if (have.required) return "it is required";
  if (column.type === "integer") return have.type === "integer" ? null : `it is ${have.type}`;
  const missing = column.elements.filter((e) => !(have.elements ?? []).includes(e));
  return missing.length > 0 ? `it does not take ${missing.join(", ")}` : null;
}

console.log(`${isWrite ? "Adding columns" : "Dry run, nothing is changed"}: project ${project}, database ${DATABASE_ID}`);
const live = new Map();
for (const { tableId } of wanted) if (!live.has(tableId)) live.set(tableId, await liveColumns(tableId));

// Every check before the first change.
const missing = [];
for (const { tableId, column } of wanted) {
  const have = live.get(tableId).get(column.key);
  if (!have) missing.push({ tableId, column });
  else {
    const wrong = mismatch(have, column);
    if (wrong) throw new Error(`${tableId}.${column.key} is there already, but ${wrong}. Nothing was changed.`);
  }
  console.log(`  ${have ? "there  " : "missing"}  ${tableId}.${column.key}`);
}

if (missing.length === 0) console.log("All five columns are there. Nothing to do.");
else if (!isWrite) console.log(`${missing.length} to add. Run again with --write to add them.`);
else {
  for (const { tableId, column } of missing) {
    const base = { databaseId: DATABASE_ID, tableId, key: column.key, required: false };
    if (column.type === "enum") await db.createEnumColumn({ ...base, elements: column.elements });
    else await db.createIntegerColumn({ ...base, min: column.min, max: column.max });
    console.log(`  added    ${tableId}.${column.key}`);
  }
  // Appwrite makes a column in the background: wait until each can be written.
  const waiting = new Set(missing.map(({ tableId, column }) => `${tableId}.${column.key}`));
  for (let i = 0; i < 60 && waiting.size > 0; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1000));
    for (const tableId of new Set([...waiting].map((name) => name.split(".")[0]))) {
      for (const [columnKey, c] of await liveColumns(tableId)) {
        if (c.status === "failed" && waiting.has(`${tableId}.${columnKey}`)) throw new Error(`${tableId}.${columnKey} failed: ${c.error ?? "no reason given"}`);
        if (c.status === "available") waiting.delete(`${tableId}.${columnKey}`);
      }
    }
  }
  if (waiting.size > 0) throw new Error(`Not ready after 60s: ${[...waiting].join(", ")}. Run the dry run again in a minute.`);
  console.log("Done: all five columns are ready.");
}
