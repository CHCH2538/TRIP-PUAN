// The deploy's database step (SUC-115, ADR 0015): adds the tables, columns and indexes that
// src/server/data/schema.ts has and the Appwrite database lacks. It never changes or deletes anything;
// a difference that needs more than an addition stops the deploy with nothing written.
//
//   node scripts/sync-schema.mjs --target live                       compare only, writes nothing
//   node scripts/sync-schema.mjs --target live --write --expect <id> add exactly the list with that id
//   node scripts/sync-schema.mjs --target dev --write                add what is missing on DEV
//
// Needs APPWRITE_PROJECT_ID and APPWRITE_SCHEMA_KEY; APPWRITE_ENDPOINT is optional. Comparing needs the
// databases, tables, columns and indexes read scopes; --write also needs tables, columns and indexes
// write, and on DEV databases write, buckets read and buckets write for the first run.
// Prints names only, never the key. The workflow logs of a public repo are public.
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { Client, Query, Storage, TablesDB } from "node-appwrite";
import { BUCKET_SPECS, DATABASE_ID, SCHEMA } from "../src/server/data/schema.ts";
import { applyAdditions, describeAddition, planSchema, readLiveSchema } from "../src/server/data/schema-sync.ts";
import { LIVE } from "../src/server/stage.ts";

const { values: args } = parseArgs({ options: { target: { type: "string" }, write: { type: "boolean", default: false }, expect: { type: "string" } } });
const { target } = args;
if (target !== "live" && target !== "dev") throw new Error("Say which database: --target live or --target dev");

const endpoint = process.env.APPWRITE_ENDPOINT || "https://sgp.cloud.appwrite.io/v1";
const { APPWRITE_PROJECT_ID: project, APPWRITE_SCHEMA_KEY: key } = process.env;
for (const [name, value] of Object.entries({ APPWRITE_PROJECT_ID: project, APPWRITE_SCHEMA_KEY: key })) if (!value) throw new Error(`Missing ${name}`);

// The wrong project is refused before the first call.
if (target === "live" && project !== LIVE.appwriteProjectId) throw new Error("--target live, but APPWRITE_PROJECT_ID is not the live project");
if (target === "dev" && project === LIVE.appwriteProjectId) throw new Error("--target dev, but APPWRITE_PROJECT_ID is the LIVE project. Nothing was done.");
if (target === "live" && args.write && !args.expect) throw new Error("--target live --write needs --expect with the id of the approved list");

const client = new Client().setEndpoint(endpoint).setProject(project).setKey(key);
const db = new TablesDB(client);
const inTable = (tableId) => ({ databaseId: DATABASE_ID, tableId });

/** Appwrite lists 25 at a time unless asked for more. Fewer than its own total would read as "missing". */
const PAGE = { queries: [Query.limit(100)], total: true };
function all(rows, total, what) {
  if (rows.length < total) throw new Error(`Appwrite listed ${rows.length} of ${total} ${what}; raise the limit in this script`);
  return rows;
}

const reader = {
  listTables: async () => {
    const { tables, total } = await db.listTables({ databaseId: DATABASE_ID, ...PAGE });
    return all(tables, total, "tables").map((t) => ({ id: t.$id, permissions: t.$permissions ?? [], rowSecurity: t.rowSecurity }));
  },
  listColumns: async (tableId) => {
    const { columns, total } = await db.listColumns({ ...inTable(tableId), ...PAGE });
    return all(columns, total, `columns of ${tableId}`);
  },
  listIndexes: async (tableId) => {
    const { indexes, total } = await db.listIndexes({ ...inTable(tableId), ...PAGE });
    return all(indexes, total, `indexes of ${tableId}`);
  },
};

// Creates only: the deploy step can add and nothing else.
const writer = {
  createTable: (t) => db.createTable({ ...inTable(t.id), name: t.name, permissions: [], rowSecurity: false }),
  createColumn: (tableId, c) => {
    const base = { ...inTable(tableId), key: c.key, required: c.required };
    if (c.type === "varchar") return db.createVarcharColumn({ ...base, size: c.size, encrypt: c.encrypt ?? false });
    if (c.type === "integer") return db.createIntegerColumn({ ...base, min: c.min, max: c.max });
    if (c.type === "enum") return db.createEnumColumn({ ...base, elements: c.elements });
    if (c.type === "datetime") return db.createDatetimeColumn(base);
    if (c.type === "boolean") return db.createBooleanColumn(base);
    throw new Error(`Unknown column type ${c.type}`);
  },
  createIndex: (tableId, i) => db.createIndex({ ...inTable(tableId), key: i.key, type: i.type, columns: i.columns }),
};

const missing = (error) => error?.code === 404;

/** DEV only: an empty Appwrite project gets its database and its one private bucket. */
async function setUpEmptyProject() {
  try {
    await db.get({ databaseId: DATABASE_ID });
  } catch (error) {
    if (!missing(error)) throw error;
    await db.create({ databaseId: DATABASE_ID, name: "Trip Puan DEV" });
    console.log(`made database ${DATABASE_ID}`);
  }
  const storage = new Storage(client);
  for (const bucket of BUCKET_SPECS) {
    try {
      await storage.getBucket({ bucketId: bucket.id });
    } catch (error) {
      if (!missing(error)) throw error;
      await storage.createBucket({
        bucketId: bucket.id,
        name: bucket.name,
        permissions: [],
        fileSecurity: false,
        enabled: true,
        maximumFileSize: bucket.maximumFileSize,
        allowedFileExtensions: bucket.allowedFileExtensions,
        compression: "none",
        encryption: true,
        antivirus: true,
        transformations: false,
        stripMetadata: true,
      });
      console.log(`made bucket ${bucket.id}`);
    }
  }
}

const setOutput = (name, value) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
const summary = (text) => process.env.GITHUB_STEP_SUMMARY && appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);

/** Compares and reports. Throws on a blocker. */
async function compare() {
  const plan = planSchema(SCHEMA, await readLiveSchema(reader), target);
  const lines = plan.additions.map(describeAddition);
  const id = createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 16);
  for (const note of plan.notes) console.log(`note     ${note}`);
  for (const line of lines) console.log(`missing  ${line}`);
  for (const blocker of plan.blockers) console.error(`BLOCKED  ${blocker}`);
  if (plan.blockers.length > 0) {
    summary(`### Database (${target}): stopped, nothing was changed\n${plan.blockers.map((b) => `- ${b}`).join("\n")}`);
    throw new Error(`${plan.blockers.length} difference(s) this step may not fix. Nothing was changed.`);
  }
  return { plan, lines, id };
}

async function main() {
  console.log(`${args.write ? "Adding what is missing" : "Comparing only, nothing is changed"}: ${target}, project ${project}, database ${DATABASE_ID}`);
  if (target === "dev" && args.write) await setUpEmptyProject();
  const { plan, lines, id } = await compare();

  if (!args.write) {
    setOutput("pending", lines.length > 0 ? "true" : "false");
    setOutput("plan", id);
    summary(lines.length > 0 ? `### Database (${target}): ${lines.length} to add\n${lines.map((l) => `- ${l}`).join("\n")}\n\nOnly additions. Nothing is changed or deleted.` : `### Database (${target}): nothing to add`);
    console.log(lines.length > 0 ? `${lines.length} to add. List id ${id}.` : "Nothing to add.");
    return;
  }
  // The approval was for one list. Anything else, more or less, needs a new one.
  if (args.expect && args.expect !== id) throw new Error(`The list is not the one that was approved (${args.expect}, now ${id}). Nothing was changed; run the deploy again.`);
  if (lines.length === 0) return console.log("Nothing to add.");
  await applyAdditions(plan.additions, writer, reader, { sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }, (line) => console.log(line));

  // Believe the database, not the calls: read it again before anything goes live.
  const after = await compare();
  if (after.lines.length > 0) throw new Error(`Still missing after adding: ${after.lines.length}`);
  summary(`### Database (${target}): added ${lines.length}\n${lines.map((l) => `- ${l}`).join("\n")}`);
  console.log("Done: the database has everything this version needs.");
}

try {
  await main();
} catch (error) {
  const paused = /paused/i.test(error?.message ?? "");
  console.error(`Stopped: ${error?.message ?? "unknown error"}${paused ? " Restore the project in the Appwrite Console, then run this again." : ""}`);
  process.exitCode = 1;
}
