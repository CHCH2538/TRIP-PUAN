// Creates the Appwrite database, tables, columns and indexes in src/server/data/schema.ts that are missing.
// Safe to run again: it only adds (and makes a column optional or longer when the schema does). It also resets every table to no
// permissions and row security off, and every storage bucket to private (no permissions, file security off).
//
//   node --env-file=.env.local scripts/setup-appwrite.mjs
//
// Needs APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID and an APPWRITE_API_KEY with the
// databases.write, tables.write, columns/indexes and buckets.write scopes. Prints names only, never the key.
import { Client, Storage, TablesDB } from "node-appwrite";
import { BUCKET_SPECS, DATABASE_ID, SCHEMA } from "../src/server/data/schema.ts";

const { APPWRITE_ENDPOINT: endpoint, APPWRITE_PROJECT_ID: project, APPWRITE_API_KEY: key } = process.env;
for (const [name, value] of Object.entries({ APPWRITE_ENDPOINT: endpoint, APPWRITE_PROJECT_ID: project, APPWRITE_API_KEY: key })) {
  if (!value) throw new Error(`Missing ${name}`);
}

const client = new Client().setEndpoint(endpoint).setProject(project).setKey(key);
const db = new TablesDB(client);
const storage = new Storage(client);
const notFound = (error) => error?.code === 404;

// Private: no permissions and file security off, so only the server API key reaches the files. Encrypted
// and virus-scanned; no image transformations (nothing is served from Appwrite directly).
async function ensureBucket(bucket) {
  const settings = {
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
  };
  try {
    await storage.getBucket({ bucketId: bucket.id });
    await storage.updateBucket(settings);
  } catch (error) {
    if (!notFound(error)) throw error;
    await storage.createBucket(settings);
    console.log(`created bucket ${bucket.id}`);
  }
}

async function ensureDatabase() {
  try {
    await db.get({ databaseId: DATABASE_ID });
  } catch (error) {
    if (!notFound(error)) throw error;
    await db.create({ databaseId: DATABASE_ID, name: "Trip Puan" });
    console.log(`created database ${DATABASE_ID}`);
  }
}

async function ensureTable(table) {
  try {
    await db.getTable({ databaseId: DATABASE_ID, tableId: table.id });
    await db.updateTable({ databaseId: DATABASE_ID, tableId: table.id, name: table.name, permissions: [], rowSecurity: false });
  } catch (error) {
    if (!notFound(error)) throw error;
    await db.createTable({ databaseId: DATABASE_ID, tableId: table.id, name: table.name, permissions: [], rowSecurity: false });
    console.log(`created table ${table.id}`);
  }
}

async function createColumn(tableId, c) {
  const base = { databaseId: DATABASE_ID, tableId, key: c.key, required: c.required };
  if (c.type === "varchar") return db.createVarcharColumn({ ...base, size: c.size, encrypt: c.encrypt ?? false });
  if (c.type === "integer") return db.createIntegerColumn({ ...base, min: c.min, max: c.max });
  if (c.type === "enum") return db.createEnumColumn({ ...base, elements: c.elements });
  if (c.type === "datetime") return db.createDatetimeColumn(base);
  if (c.type === "boolean") return db.createBooleanColumn(base);
  throw new Error(`Unknown column type ${c.type}`);
}

/** A varchar column the schema made optional is made optional live too (never the other way). */
async function relaxRequired(tableId, have, c) {
  if (c.type !== "varchar" || c.required || !have?.required) return;
  await db.updateVarcharColumn({ databaseId: DATABASE_ID, tableId, key: c.key, required: false, xdefault: null });
  console.log(`made ${tableId}.${c.key} optional`);
}

/** An enum column gains the values the schema added (never loses one: old rows may still hold it). */
async function widenEnum(tableId, have, c) {
  if (c.type !== "enum" || !have?.elements) return;
  const missing = c.elements.filter((e) => !have.elements.includes(e));
  if (missing.length === 0) return;
  await db.updateEnumColumn({
    databaseId: DATABASE_ID,
    tableId,
    key: c.key,
    elements: [...have.elements, ...missing],
    required: have.required,
    xdefault: have.required ? null : (have.default ?? null),
  });
  console.log(`added ${missing.join(", ")} to ${tableId}.${c.key}`);
}

/** A varchar column the schema made longer is made longer live too (never shorter: rows may not fit). */
async function widenVarchar(tableId, have, c) {
  if (c.type !== "varchar" || typeof have?.size !== "number" || c.size <= have.size) return;
  // Optional stays optional (relaxRequired may have just made it so; `have` is from before that).
  const required = have.required && c.required;
  await db.updateVarcharColumn({ databaseId: DATABASE_ID, tableId, key: c.key, required, xdefault: required ? null : (have.default ?? null), size: c.size });
  console.log(`widened ${tableId}.${c.key} to ${c.size}`);
}

async function waitForColumns(tableId) {
  for (let i = 0; i < 60; i++) {
    const { columns } = await db.listColumns({ databaseId: DATABASE_ID, tableId });
    const pending = columns.filter((c) => c.status !== "available");
    if (pending.some((c) => c.status === "failed")) throw new Error(`A column failed in ${tableId}`);
    if (pending.length === 0) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Columns in ${tableId} not ready after 60s`);
}

await ensureDatabase();
for (const table of SCHEMA) {
  await ensureTable(table);
  const { columns } = await db.listColumns({ databaseId: DATABASE_ID, tableId: table.id });
  const have = new Map(columns.map((c) => [c.key, c]));
  for (const column of table.columns) {
    if (have.has(column.key)) {
      await relaxRequired(table.id, have.get(column.key), column);
      await widenEnum(table.id, have.get(column.key), column);
      await widenVarchar(table.id, have.get(column.key), column);
      continue;
    }
    await createColumn(table.id, column);
    console.log(`created column ${table.id}.${column.key}`);
  }
  await waitForColumns(table.id);
  const { indexes } = await db.listIndexes({ databaseId: DATABASE_ID, tableId: table.id });
  const haveIndex = new Set(indexes.map((i) => i.key));
  for (const index of table.indexes.filter((i) => !haveIndex.has(i.key))) {
    await db.createIndex({ databaseId: DATABASE_ID, tableId: table.id, key: index.key, type: index.type, columns: index.columns });
    console.log(`created index ${table.id}.${index.key}`);
  }
}
for (const bucket of BUCKET_SPECS) await ensureBucket(bucket);
console.log("Appwrite schema is up to date.");
