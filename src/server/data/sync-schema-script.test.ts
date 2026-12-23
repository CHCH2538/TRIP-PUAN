import { afterEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LIVE } from "../stage";
import { SCHEMA } from "./schema";

/**
 * Runs scripts/sync-schema.mjs as the deploy does, with the real Appwrite SDK, against a made-up Appwrite
 * on this machine. Any request that is not a read or a create is recorded and answered with an error.
 */
type Item = Record<string, unknown> & { key: string };
type Table = { $id: string; $permissions: string[]; rowSecurity: boolean; columns: Item[]; indexes: Item[] };

let server: Server | undefined;
afterEach(() => server?.close());

const column = (c: Item): Item => ({ status: "available", array: false, ...c });
const fullDatabase = (): Table[] =>
  SCHEMA.map((t) => ({
    $id: t.id,
    $permissions: [],
    rowSecurity: false,
    columns: t.columns.map((c) => column({ ...c, type: c.type === "enum" ? "string" : c.type })),
    indexes: t.indexes.map((i) => ({ ...i, status: "available" })),
  }));

async function appwrite(tables: Table[], { hasDatabase = true, refuse }: { hasDatabase?: boolean; refuse?: string } = {}) {
  const writes: string[] = [];
  const state = { hasDatabase, bucket: hasDatabase };
  server = createServer((request, response) => {
    let text = "";
    request.on("data", (chunk) => (text += chunk));
    request.on("end", () => {
      const send = (code: number, body: unknown) => response.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
      const path = new URL(request.url!, "http://x").pathname.replace("/v1/", "");
      if (request.method !== "GET") writes.push(`${request.method} ${path}`);
      const body = text ? (JSON.parse(text) as Item & { tableId: string; elements?: string[] }) : undefined;
      const [root, , , tableId, what, kind] = path.split("/");
      const table = tables.find((t) => t.$id === tableId);
      if (request.method === "GET") {
        // As Appwrite does: 25 at a time unless a limit is asked for.
        const asked = [...new URL(request.url!, "http://x").searchParams.values()].join().match(/"method":"limit","values":\[(\d+)\]/);
        const page = <T>(rows: T[]) => rows.slice(0, asked ? Number(asked[1]) : 25);
        if (root === "storage") return state.bucket ? send(200, { $id: "slips" }) : send(404, { message: "no bucket", code: 404 });
        if (path === "tablesdb/tp") return state.hasDatabase ? send(200, { $id: "tp" }) : send(404, { message: "no database", code: 404 });
        if (path === "tablesdb/tp/tables") return send(200, { total: tables.length, tables: page(tables) });
        if (table && what === "columns") return send(200, { total: table.columns.length, columns: page(table.columns) });
        if (table && what === "indexes") return send(200, { total: table.indexes.length, indexes: page(table.indexes) });
      }
      if (request.method === "POST" && body) {
        if (refuse && path.endsWith(refuse)) return send(500, { message: "Appwrite is having a bad day", code: 500 });
        if (path === "tablesdb") state.hasDatabase = true;
        else if (path === "storage/buckets") state.bucket = true;
        else if (path === "tablesdb/tp/tables") tables.push({ $id: body.tableId, $permissions: [], rowSecurity: false, columns: [], indexes: [] });
        else if (table && what === "columns") table.columns.push(column({ ...body, type: kind === "enum" ? "string" : kind }));
        else if (table && what === "indexes") table.indexes.push({ ...body, status: "available" });
        else return send(404, { message: "no such route", code: 404 });
        return send(202, body);
      }
      return send(405, { message: "only reads and creates", code: 405 });
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;

  const run = (args: string[], env: Record<string, string> = {}) => {
    const output = join(mkdtempSync(join(tmpdir(), "sync-")), "output");
    writeFileSync(output, "");
    return new Promise<{ code: number; text: string; outputs: string }>((resolve) => {
      execFile(
        process.execPath,
        ["scripts/sync-schema.mjs", ...args],
        { env: { PATH: process.env.PATH, APPWRITE_ENDPOINT: endpoint, APPWRITE_PROJECT_ID: LIVE.appwriteProjectId, APPWRITE_SCHEMA_KEY: "a-secret-key", GITHUB_OUTPUT: output, NO_PROXY: "127.0.0.1", ...env } as unknown as NodeJS.ProcessEnv },
        (error, stdout, stderr) => resolve({ code: error ? Number(error.code) || 1 : 0, text: stdout + stderr, outputs: readFileSync(output, "utf8") }),
      );
    });
  };
  return { writes, run };
}

const drop = (tables: Table[], id: string, key: string) => {
  const table = tables.find((t) => t.$id === id)!;
  table.columns = table.columns.filter((c) => c.key !== key);
  return tables;
};
const planOf = (outputs: string) => /plan=(\w+)/.exec(outputs)![1]!;

describe("scripts/sync-schema.mjs", { timeout: 60_000 }, () => {
  it("compares without writing: nothing missing", async () => {
    const live = await appwrite(fullDatabase());
    const result = await live.run(["--target", "live"]);
    expect(result).toMatchObject({ code: 0 });
    expect(result.outputs).toContain("pending=false");
    expect(live.writes).toEqual([]);
  });

  it("lists what is missing, then adds exactly the approved list", async () => {
    const live = await appwrite(drop(drop(fullDatabase(), "trips", "moneyMode"), "members", "budgetSatang"));
    const compared = await live.run(["--target", "live"]);
    expect(compared.text).toContain("new column trips.moneyMode (one of log/treat, optional)");
    expect(compared.outputs).toContain("pending=true");
    expect(live.writes).toEqual([]);

    const added = await live.run(["--target", "live", "--write", "--expect", planOf(compared.outputs)]);
    expect(added.text).toContain("Done: the database has everything this version needs.");
    expect(added.code).toBe(0);
    expect(live.writes).toEqual(["POST tablesdb/tp/tables/trips/columns/enum", "POST tablesdb/tp/tables/members/columns/integer"]);
    expect(compared.text + added.text).not.toContain("a-secret-key");
  });

  it("writes nothing when the list is not the approved one, or no list was approved", async () => {
    const live = await appwrite(drop(fullDatabase(), "trips", "moneyMode"));
    expect(await live.run(["--target", "live", "--write", "--expect", "0000000000000000"])).toMatchObject({ code: 1 });
    expect(await live.run(["--target", "live", "--write"])).toMatchObject({ code: 1 });
    expect(live.writes).toEqual([]);
  });

  it("writes nothing when one difference needs more than an addition", async () => {
    const tables = drop(fullDatabase(), "trips", "moneyMode");
    tables.find((t) => t.$id === "trips")!.columns.find((c) => c.key === "name")!.size = 10;
    const live = await appwrite(tables);
    const result = await live.run(["--target", "live"]);
    expect(result.code).toBe(1);
    expect(result.text).toMatch(/BLOCKED {2}trips\.name: it holds 10 characters/);
    expect(live.writes).toEqual([]);
  });

  it("ends in failure when Appwrite refuses an addition, so nothing goes live", async () => {
    const live = await appwrite(drop(fullDatabase(), "trips", "moneyMode"), { refuse: "/columns/enum" });
    const compared = await live.run(["--target", "live"]);
    const result = await live.run(["--target", "live", "--write", "--expect", planOf(compared.outputs)]);
    expect(result.code).toBe(1);
    expect(result.text).toContain("Appwrite is having a bad day");
  });

  it("sets up an empty DEV project from nothing, and only ever creates", async () => {
    const dev = await appwrite([], { hasDatabase: false });
    const result = await dev.run(["--target", "dev", "--write"], { APPWRITE_PROJECT_ID: "devproject" });
    expect(result.text).toContain("Done: the database has everything this version needs.");
    expect(result.code).toBe(0);
    expect(dev.writes.every((w) => w.startsWith("POST "))).toBe(true);
    expect(dev.writes.slice(0, 2)).toEqual(["POST tablesdb", "POST storage/buckets"]);
  });

  it("refuses the wrong project before the first call", async () => {
    const live = await appwrite([]);
    expect((await live.run(["--target", "dev", "--write"])).text).toContain("is the LIVE project");
    expect((await live.run(["--target", "live"], { APPWRITE_PROJECT_ID: "devproject" })).text).toContain("is not the live project");
    expect(live.writes).toEqual([]);
  });
});
