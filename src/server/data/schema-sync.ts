/**
 * What a deploy may do to the Appwrite schema (SUC-115, ADR 0015): add what `schema.ts` has and the
 * database lacks. Nothing here can change or delete: `SchemaWriter` has only create calls, and a
 * difference that would need more is a blocker, which stops the deploy before anything is written.
 *
 * Plain code with type-only imports, so `scripts/sync-schema.mjs` can load it with Node's type stripping.
 */
import type { ColumnSpec, IndexSpec, TableSpec } from "./schema";

/** `live`: people's Trips. `dev`: made-up Trips only, so an empty project is set up from nothing. */
export type Target = "live" | "dev";

/** A column as Appwrite lists it. Only the fields the comparison reads. */
export type LiveColumn = {
  key: string;
  type: string;
  status: string;
  required: boolean;
  array?: boolean | null;
  size?: number;
  min?: number | bigint | null;
  max?: number | bigint | null;
  elements?: string[];
  encrypt?: boolean | null;
};

export type LiveIndex = { key: string; type: string; status: string; columns: string[] };

export type LiveTable = { id: string; permissions: string[]; rowSecurity: boolean; columns: LiveColumn[]; indexes: LiveIndex[] };

export type Addition =
  | { kind: "table"; table: TableSpec }
  | { kind: "column"; tableId: string; column: ColumnSpec }
  | { kind: "index"; tableId: string; index: IndexSpec };

export type SchemaPlan = {
  /** In the order they are made. */
  additions: Addition[];
  /** Any one of these stops the deploy with nothing written. */
  blockers: string[];
  /** Worth reading, stops nothing. */
  notes: string[];
};

/** Every write the deploy step can make. Creates only, on purpose: do not add an update or a delete. */
export type SchemaWriter = {
  createTable(table: TableSpec): Promise<unknown>;
  createColumn(tableId: string, column: ColumnSpec): Promise<unknown>;
  createIndex(tableId: string, index: IndexSpec): Promise<unknown>;
};

export type SchemaReader = {
  listTables(): Promise<Pick<LiveTable, "id" | "permissions" | "rowSecurity">[]>;
  listColumns(tableId: string): Promise<LiveColumn[]>;
  listIndexes(tableId: string): Promise<LiveIndex[]>;
};

const BY_HAND = "change it by hand first (scripts/setup-appwrite.mjs), then deploy again";

/** The type names Appwrite gives each kind of column we make. An enum is a `string` with elements in older projects. */
const LIVE_TYPES: Record<ColumnSpec["type"], readonly string[]> = {
  varchar: ["varchar", "string"],
  integer: ["integer", "bigint"],
  enum: ["enum", "string"],
  datetime: ["datetime"],
  boolean: ["boolean"],
};

/** Why the app could not use this live column as the schema describes it, or null. */
export function columnProblem(column: ColumnSpec, live: LiveColumn): string | null {
  if (live.status !== "available") return `it is "${live.status}" in Appwrite; look at it in the Console`;
  const isEnum = Array.isArray(live.elements);
  if (!LIVE_TYPES[column.type].includes(live.type) || isEnum !== (column.type === "enum") || live.array) {
    return `it is ${live.array ? "a list of " : ""}${isEnum ? "enum" : live.type}, the code expects ${column.type}; a type can't be changed in place`;
  }
  if (live.required && !column.required) return `it is required and the code leaves it empty; ${BY_HAND}`;
  if (column.type === "varchar") {
    if (typeof live.size === "number" && live.size < column.size) return `it holds ${live.size} characters and the code writes up to ${column.size}; ${BY_HAND}`;
    if (column.encrypt && !live.encrypt) return "it is not encrypted and the code expects it to be; it can't be changed in place";
  }
  if (column.type === "enum") {
    const missing = column.elements.filter((e) => !live.elements!.includes(e));
    if (missing.length > 0) return `it does not take ${missing.join(", ")}; ${BY_HAND}`;
  }
  if (column.type === "integer") {
    // Appwrite may give a 64-bit limit as a bigint. No limit is wide enough.
    const min = live.min == null ? -Infinity : Number(live.min);
    const max = live.max == null ? Infinity : Number(live.max);
    if (min > column.min || max < column.max) return `it takes ${min} to ${max} and the code writes ${column.min} to ${column.max}; ${BY_HAND}`;
  }
  return null;
}

function indexProblem(index: IndexSpec, live: LiveIndex): string | null {
  if (live.status !== "available") return `it is "${live.status}" in Appwrite; look at it in the Console`;
  if (live.type !== index.type || live.columns.join() !== index.columns.join()) {
    return `it is ${live.type} on ${live.columns.join(", ")}, the code expects ${index.type} on ${index.columns.join(", ")}; give the new index its own name`;
  }
  return null;
}

/** Compares the schema in the code with the live one. Reads nothing itself and writes nothing. */
export function planSchema(schema: readonly TableSpec[], live: readonly LiveTable[], target: Target): SchemaPlan {
  const additions: Addition[] = [];
  const blockers: string[] = [];
  const notes: string[] = [];
  const liveById = new Map(live.map((t) => [t.id, t]));

  for (const table of schema) {
    const have = liveById.get(table.id);
    if (!have) {
      additions.push({ kind: "table", table });
      continue;
    }
    if (have.permissions.length > 0 || have.rowSecurity) blockers.push(`${table.id}: browsers may be able to read this table (it has permissions or row security on); put it back to none in the Console`);

    const columns = new Map(have.columns.map((c) => [c.key, c]));
    for (const column of table.columns) {
      const there = columns.get(column.key);
      const name = `${table.id}.${column.key}`;
      if (there) {
        const problem = columnProblem(column, there);
        if (problem) blockers.push(`${name}: ${problem}`);
      } else if (column.required && target === "live") {
        // Rows that are there already would have no value for it, and the version still running would not send one.
        blockers.push(`${name}: a new column on a table that is there already must be optional (if an earlier deploy stopped while making this table, delete the empty table in the Console)`);
      } else additions.push({ kind: "column", tableId: table.id, column });
    }
    const indexes = new Map(have.indexes.map((i) => [i.key, i]));
    for (const index of table.indexes) {
      const there = indexes.get(index.key);
      const problem = there ? indexProblem(index, there) : null;
      if (problem) blockers.push(`${table.id} index ${index.key}: ${problem}`);
      if (!there) additions.push({ kind: "index", tableId: table.id, index });
    }

    const inCode = new Set(table.columns.map((c) => c.key));
    for (const c of have.columns) if (!inCode.has(c.key)) notes.push(`${table.id}.${c.key} is in the database but not in the code; left as it is`);
    const indexesInCode = new Set(table.indexes.map((i) => i.key));
    for (const i of have.indexes) if (!indexesInCode.has(i.key)) notes.push(`${table.id} index ${i.key} is in the database but not in the code; left as it is`);
  }
  const tablesInCode = new Set(schema.map((t) => t.id));
  for (const t of live) if (!tablesInCode.has(t.id)) notes.push(`table ${t.id} is in the database but not in the code; left as it is`);
  return { additions, blockers, notes };
}

/** One line per addition, everything it would make included. This is what the owner approves. */
export function describeAddition(a: Addition): string {
  if (a.kind === "table") {
    const columns = a.table.columns.map((c) => describeColumn(c)).join("; ");
    const indexes = a.table.indexes.map((i) => describeIndex(i)).join("; ");
    return `new table ${a.table.id}: ${columns}${indexes ? ` | indexes: ${indexes}` : ""}`;
  }
  return a.kind === "column" ? `new column ${a.tableId}.${describeColumn(a.column)}` : `new index ${a.tableId}.${describeIndex(a.index)}`;
}

function describeColumn(c: ColumnSpec): string {
  const detail =
    c.type === "varchar" ? `text up to ${c.size}${c.encrypt ? ", encrypted" : ""}` : c.type === "integer" ? `number ${c.min} to ${c.max}` : c.type === "enum" ? `one of ${c.elements.join("/")}` : c.type;
  return `${c.key} (${detail}, ${c.required ? "required" : "optional"})`;
}

const describeIndex = (i: IndexSpec): string => `${i.key} (${i.type} on ${i.columns.join(", ")})`;

/** Reads the whole live schema. */
export async function readLiveSchema(reader: SchemaReader): Promise<LiveTable[]> {
  const tables: LiveTable[] = [];
  for (const t of await reader.listTables()) tables.push({ ...t, columns: await reader.listColumns(t.id), indexes: await reader.listIndexes(t.id) });
  return tables;
}

type WaitOptions = { sleep: (ms: number) => Promise<void>; tries?: number };

/** Appwrite can make columns and indexes in the background: waits until every one named is ready. */
async function waitUntilReady(what: string, keys: readonly string[], list: () => Promise<{ key: string; status: string }[]>, { sleep, tries = 90 }: WaitOptions): Promise<void> {
  let waiting: string[] = [];
  for (let i = 0; i < tries; i++) {
    if (i > 0) await sleep(1000);
    const status = new Map((await list()).map((x) => [x.key, x.status]));
    const broken = keys.find((k) => ["failed", "stuck", "deleting"].includes(status.get(k) ?? ""));
    if (broken) throw new Error(`${what} ${broken} is "${status.get(broken)}" in Appwrite`);
    waiting = keys.filter((k) => status.get(k) !== "available");
    if (waiting.length === 0) return;
  }
  throw new Error(`${what} ${waiting.join(", ")} not ready in time`);
}

/**
 * Makes the additions, in order. Throws at the first one that fails, and the deploy stops there: what was
 * already made stays, unused and harmless, and the next run carries on from it.
 */
export async function applyAdditions(additions: readonly Addition[], writer: SchemaWriter, reader: SchemaReader, wait: WaitOptions, log: (line: string) => void): Promise<void> {
  // A table's own columns and indexes go through the same steps as anyone else's.
  const tables = additions.flatMap((a) => (a.kind === "table" ? [a.table] : []));
  const columns: [string, ColumnSpec][] = [
    ...tables.flatMap((t) => t.columns.map((c): [string, ColumnSpec] => [t.id, c])),
    ...additions.flatMap((a): [string, ColumnSpec][] => (a.kind === "column" ? [[a.tableId, a.column]] : [])),
  ];
  const indexes: [string, IndexSpec][] = [
    ...tables.flatMap((t) => t.indexes.map((i): [string, IndexSpec] => [t.id, i])),
    ...additions.flatMap((a): [string, IndexSpec][] => (a.kind === "index" ? [[a.tableId, a.index]] : [])),
  ];

  for (const tableId of new Set([...tables.map((t) => t.id), ...columns.map(([id]) => id), ...indexes.map(([id]) => id)])) {
    const table = tables.find((t) => t.id === tableId);
    if (table) {
      await writer.createTable(table);
      log(`made table ${tableId}`);
    }
    const newColumns = columns.filter(([id]) => id === tableId).map(([, c]) => c);
    for (const column of newColumns) {
      await writer.createColumn(tableId, column);
      log(`made column ${tableId}.${column.key}`);
    }
    // An index needs its columns, so they are ready before the first index.
    if (newColumns.length > 0) await waitUntilReady(`${tableId} column`, newColumns.map((c) => c.key), () => reader.listColumns(tableId), wait);
    const newIndexes = indexes.filter(([id]) => id === tableId).map(([, i]) => i);
    for (const index of newIndexes) {
      await writer.createIndex(tableId, index);
      log(`made index ${tableId}.${index.key}`);
    }
    if (newIndexes.length > 0) await waitUntilReady(`${tableId} index`, newIndexes.map((i) => i.key), () => reader.listIndexes(tableId), wait);
  }
}
