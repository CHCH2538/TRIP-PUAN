import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { SCHEMA, type ColumnSpec, type IndexSpec, type TableSpec } from "./schema";
import { applyAdditions, columnProblem, describeAddition, planSchema, readLiveSchema, type LiveColumn, type LiveIndex, type LiveTable, type SchemaReader, type SchemaWriter } from "./schema-sync";

/** The live column Appwrite would list for a spec it made. */
function liveColumn(c: ColumnSpec, over: Partial<LiveColumn> = {}): LiveColumn {
  const base = { key: c.key, type: c.type as string, status: "available", required: c.required, array: false };
  const own = c.type === "varchar" ? { size: c.size, encrypt: c.encrypt ?? false } : c.type === "integer" ? { min: c.min, max: c.max } : c.type === "enum" ? { type: "string", elements: c.elements } : {};
  return { ...base, ...own, ...over };
}
const liveIndex = (i: IndexSpec): LiveIndex => ({ ...i, status: "available" });
const liveTable = (t: TableSpec): LiveTable => ({ id: t.id, permissions: [], rowSecurity: false, columns: t.columns.map((c) => liveColumn(c)), indexes: t.indexes.map(liveIndex) });
const liveSchema = (schema: readonly TableSpec[] = SCHEMA) => schema.map(liveTable);

const TABLE: TableSpec = {
  id: "things",
  name: "Things",
  columns: [
    { key: "name", type: "varchar", size: 60, required: true },
    { key: "count", type: "integer", required: false, min: 0, max: 10 },
    { key: "kind", type: "enum", required: false, elements: ["a", "b"] },
    { key: "at", type: "datetime", required: false },
    { key: "on", type: "boolean", required: false },
  ],
  indexes: [{ key: "by_name", type: "key", columns: ["name"] }],
};
const [NAME, COUNT, KIND] = TABLE.columns as [ColumnSpec, ColumnSpec, ColumnSpec];
const without = (t: LiveTable, ...keys: string[]): LiveTable => ({ ...t, columns: t.columns.filter((c) => !keys.includes(c.key)) });

/** An Appwrite that keeps what it is told to make. `slow`: calls until a new column or index is ready. */
function fakeAppwrite(start: LiveTable[], { slow = 0, failOn, breakOn }: { slow?: number; failOn?: string; breakOn?: string } = {}) {
  const tables = new Map(start.map((t) => [t.id, structuredClone(t)]));
  const calls: string[] = [];
  const age = new Map<string, number>();
  const make = (name: string) => {
    calls.push(name);
    if (name === failOn) throw new Error(`Appwrite said no to ${name}`);
  };
  const ripen = <T extends { key: string; status: string }>(tableId: string, items: T[]): T[] =>
    items.map((x) => {
      const id = `${tableId}.${x.key}`;
      if (x.status !== "processing") return x;
      const seen = (age.get(id) ?? 0) + 1;
      age.set(id, seen);
      if (id === breakOn) x.status = "failed";
      else if (seen > slow) x.status = "available";
      return { ...x };
    });
  const writer: SchemaWriter = {
    createTable: async (t) => (make(`table ${t.id}`), tables.set(t.id, { id: t.id, permissions: [], rowSecurity: false, columns: [], indexes: [] })),
    createColumn: async (id, c) => (make(`column ${id}.${c.key}`), tables.get(id)!.columns.push(liveColumn(c, { status: "processing" }))),
    createIndex: async (id, i) => {
      make(`index ${id}.${i.key}`);
      for (const key of i.columns) expect(tables.get(id)!.columns.find((c) => c.key === key)?.status).toBe("available");
      tables.get(id)!.indexes.push({ ...liveIndex(i), status: "processing" });
    },
  };
  const reader: SchemaReader = {
    listTables: async () => [...tables.values()].map(({ id, permissions, rowSecurity }) => ({ id, permissions, rowSecurity })),
    listColumns: async (id) => ripen(id, tables.get(id)!.columns),
    listIndexes: async (id) => ripen(id, tables.get(id)!.indexes),
  };
  const run = async (schema: readonly TableSpec[], target: "live" | "dev" = "live") => {
    const plan = planSchema(schema, await readLiveSchema(reader), target);
    if (plan.blockers.length === 0) await applyAdditions(plan.additions, writer, reader, { sleep: async () => {}, tries: 5 }, () => {});
    return plan;
  };
  return { calls, reader, writer, run };
}

describe("planSchema", () => {
  it("has nothing to do when the database matches the code", () => {
    expect(planSchema(SCHEMA, liveSchema(), "live")).toEqual({ additions: [], blockers: [], notes: [] });
  });

  it("finds SUC-113's five columns on a database from before it", () => {
    const added = ["trips.moneyMode", "trips.budgetType", "trips.budgetSatang", "members.budgetSatang", "side_expenses.kind"];
    const before = liveSchema().map((t) => without(t, ...added.filter((a) => a.startsWith(`${t.id}.`)).map((a) => a.split(".")[1]!)));
    const plan = planSchema(SCHEMA, before, "live");
    expect(plan.blockers).toEqual([]);
    expect(plan.additions.map((a) => (a.kind === "column" ? `${a.tableId}.${a.column.key}` : a.kind)).toSorted()).toEqual(added.toSorted());
  });

  it("adds a missing optional column, index and whole table", () => {
    const other: TableSpec = { ...TABLE, id: "others" };
    const live = { ...without(liveTable(TABLE), "count"), indexes: [] };
    const plan = planSchema([TABLE, other], [live], "live");
    expect(plan.blockers).toEqual([]);
    expect(plan.additions).toEqual([
      { kind: "column", tableId: "things", column: COUNT },
      { kind: "index", tableId: "things", index: TABLE.indexes[0] },
      { kind: "table", table: other },
    ]);
  });

  it("refuses a new required column on a live table, and allows it on DEV", () => {
    const live = [without(liveTable(TABLE), "name")];
    expect(planSchema([TABLE], live, "live").blockers.join()).toMatch(/things\.name: .*must be optional/);
    expect(planSchema([TABLE], live, "dev").blockers).toEqual([]);
  });

  it.each<[string, ColumnSpec, Partial<LiveColumn>, RegExp]>([
    ["a longer text", NAME, { size: 59 }, /holds 59 characters/],
    ["another type", COUNT, { type: "varchar" }, /it is varchar/],
    ["text where the code has a list of values", KIND, { elements: undefined }, /expects enum/],
    ["a list of values where the code has text", NAME, { type: "string", elements: ["x"] }, /it is enum/],
    ["an array", COUNT, { array: true }, /a list of/],
    ["a new enum value", KIND, { elements: ["a"] }, /does not take b/],
    ["a smaller number range", COUNT, { max: 9 }, /takes 0 to 9/],
    ["a column made optional", COUNT, { required: true }, /it is required/],
    ["a column that failed", COUNT, { status: "failed" }, /"failed"/],
    ["text that should be encrypted", { key: "name", type: "varchar", size: 60, required: true, encrypt: true }, { encrypt: false }, /not encrypted/],
  ])("stops, and adds nothing for, %s", (_name, column, over, message) => {
    const table: TableSpec = { ...TABLE, columns: TABLE.columns.map((c) => (c.key === column.key ? column : c)) };
    const live = liveTable(table);
    live.columns = live.columns.map((c) => (c.key === column.key ? liveColumn(column, over) : c));
    const plan = planSchema([table], [live], "live");
    expect(plan.blockers.join()).toMatch(message);
    expect(plan.additions).toEqual([]);
  });

  it("takes what is wider than the code needs, and 64-bit limits as bigint", () => {
    expect(columnProblem(NAME, liveColumn(NAME, { size: 200, type: "string" }))).toBeNull();
    expect(columnProblem(KIND, liveColumn(KIND, { type: "enum", elements: ["a", "b", "old"] }))).toBeNull();
    expect(columnProblem(COUNT, liveColumn(COUNT, { type: "bigint", min: -9223372036854775808n, max: 9223372036854775807n }))).toBeNull();
    expect(columnProblem(COUNT, liveColumn(COUNT, { min: null, max: null }))).toBeNull();
  });

  it("stops on an index that means something else, and on a table browsers could read", () => {
    const live = liveTable(TABLE);
    expect(planSchema([TABLE], [{ ...live, indexes: [{ ...live.indexes[0]!, type: "unique" }] }], "live").blockers.join()).toMatch(/index by_name/);
    expect(planSchema([TABLE], [{ ...live, permissions: ['read("any")'] }], "live").blockers.join()).toMatch(/browsers/);
    expect(planSchema([TABLE], [{ ...live, rowSecurity: true }], "live").blockers.join()).toMatch(/browsers/);
  });

  it("only mentions what is in the database and not in the code", () => {
    const live = liveTable(TABLE);
    live.columns.push(liveColumn({ key: "old", type: "boolean", required: false }));
    live.indexes.push({ key: "old_index", type: "key", status: "available", columns: ["old"] });
    const plan = planSchema([TABLE], [live, liveTable({ ...TABLE, id: "gone" })], "live");
    expect(plan.additions).toEqual([]);
    expect(plan.blockers).toEqual([]);
    expect(plan.notes).toHaveLength(3);
  });
});

describe("applyAdditions", () => {
  it("sets up an empty DEV database with the whole schema, then has nothing left to do", async () => {
    const appwrite = fakeAppwrite([], { slow: 2 });
    await appwrite.run(SCHEMA, "dev");
    expect(planSchema(SCHEMA, await readLiveSchema(appwrite.reader), "live")).toEqual({ additions: [], blockers: [], notes: [] });
    expect(appwrite.calls.filter((c) => c.startsWith("table"))).toHaveLength(SCHEMA.length);
  });

  it("makes only what is missing", async () => {
    const appwrite = fakeAppwrite([without(liveTable(TABLE), "count", "on")]);
    await appwrite.run([TABLE]);
    expect(appwrite.calls).toEqual(["column things.count", "column things.on"]);
  });

  it("stops at the first failure, and the next run carries on from there", async () => {
    const start = [{ ...without(liveTable(TABLE), "count", "on"), indexes: [] }];
    const failing = fakeAppwrite(start, { failOn: "column things.on" });
    await expect(failing.run([TABLE])).rejects.toThrow(/said no/);
    expect(failing.calls).toEqual(["column things.count", "column things.on"]);
    // The index that comes after it was never tried.
    const again = fakeAppwrite(await readLiveSchema(failing.reader));
    await again.run([TABLE]);
    expect(again.calls).toEqual(["column things.on", "index things.by_name"]);
  });

  it("fails when Appwrite can't make a column, or never finishes it", async () => {
    const start = [without(liveTable(TABLE), "count")];
    await expect(fakeAppwrite(start, { breakOn: "things.count" }).run([TABLE])).rejects.toThrow(/count is "failed"/);
    await expect(fakeAppwrite(start, { slow: 100 }).run([TABLE])).rejects.toThrow(/count not ready in time/);
  });
});

describe("what the owner approves", () => {
  it("names the column, its kind and whether it is optional", () => {
    expect(describeAddition({ kind: "column", tableId: "things", column: KIND })).toBe("new column things.kind (one of a/b, optional)");
    expect(describeAddition({ kind: "index", tableId: "things", index: TABLE.indexes[0]! })).toBe("new index things.by_name (key on name)");
    expect(describeAddition({ kind: "table", table: TABLE })).toMatch(/^new table things: name \(text up to 60, required\); .* \| indexes: by_name/);
  });
});

describe("the deploy itself", () => {
  const script = readFileSync("scripts/sync-schema.mjs", "utf8");
  const workflow = readFileSync(".github/workflows/deploy.yml", "utf8");
  /** Each job's text, by name. */
  const jobs = Object.fromEntries(
    workflow
      .slice(workflow.indexOf("\njobs:\n") + 7)
      .split(/\n(?=  [a-z-]+:\n)/)
      .map((text) => [/^\s*([a-z-]+):/.exec(text)![1]!, text]),
  );

  it("the script has no call that changes or deletes", () => {
    const calls = [...script.matchAll(/\b(?:db|storage)\.([A-Za-z]+)\(/g)].map((m) => m[1]!);
    expect(calls.length).toBeGreaterThan(10);
    for (const call of calls) expect(call).toMatch(/^(create|list|get)/);
    expect(script).not.toMatch(/\bfetch\(|\.call\(/);
  });

  it("the key that can write is only in the job that waits for approval, and in DEV's own", () => {
    expect(Object.keys(jobs).toSorted()).toEqual(["dev", "preview", "production", "schema-add", "schema-compare"]);
    const withKey = Object.keys(jobs).filter((name) => jobs[name]!.includes("APPWRITE_SCHEMA_KEY"));
    expect(withKey.toSorted()).toEqual(["dev", "schema-add", "schema-compare"]);
    expect(jobs["schema-add"]).toContain("environment: PRD-schema-write\n");
    expect(jobs["schema-compare"]).toContain("environment: PRD-schema-read\n");
    expect(jobs["schema-compare"]).not.toContain("--write");
    expect(jobs.dev).toContain("environment: DEV\n");
    for (const text of Object.values(jobs)) expect(text).not.toContain("upload-artifact");
  });

  it("DEV never deploys to the live site, and the live site never runs from DEV", () => {
    expect(jobs.dev).toContain("github.ref == 'refs/heads/DEV'");
    // The live project ID is the workflow's default, so every DEV step that calls Vercel names its own.
    const vercelSteps = jobs.dev!.split("\n      - ").filter((step) => step.includes("$VERCEL_CLI"));
    expect(vercelSteps).toHaveLength(2);
    for (const step of vercelSteps) expect(step).toContain("VERCEL_PROJECT_ID: ${{ vars.VERCEL_PROJECT_ID }}");
    expect(jobs.production).not.toContain("refs/heads/DEV");
  });
});
