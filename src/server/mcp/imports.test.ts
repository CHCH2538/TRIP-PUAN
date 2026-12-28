import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Security MUST 13 (SUC-29): Claude's tools reach data only through the same gated reads and mutations
 * the screens use, so this layer can't add a second permission path. Nothing under src/server/mcp may
 * import the Appwrite SDK, the table names or a database handle, and from the data layer it takes only
 * `get…For` / `list…For` reads (each checks the actor itself), the two errors, and types. Named below:
 * the `(db, …)` helpers that trust the page to have checked first, and the gated reads that still hand
 * out what Claude must never get (a whole PromptPay ID in a QR payload, a Slip's image bytes).
 */

const DIR = join(process.cwd(), "src", "server", "mcp");
const BANNED_MODULES = [/^node-appwrite/, /(^|\/)data\/db$/, /(^|\/)data\/schema$/, /(^|\/)server\/appwrite$/, /^\.\.\/appwrite$/];
const BANNED_NAMES = [
  "TABLES",
  "tablesDb",
  "createAdminClient",
  "getAccountChangedNotice",
  "getSettlementRow",
  "getWalletRow",
  "getMoneyHolderName",
  "getSlipRow",
  "getPayeePromptPayFor",
  "getSlipImageFor",
  "listConfirmedSlipsFor",
];
const DATA_VALUES = /^((get|list)[A-Za-z]+For|ForbiddenError|InvalidInputError)$/;
/**
 * PR 3: the write tools' mutations, by name, each the one its Server Action calls. Anything else
 * (recordPayment, markTransferReceived, createTrip, the PromptPay and Money holder changes, …) stays out.
 * Plus: the Change history marker /api/mcp wraps the database in. Gone with SUC-89 (ADR 0007 section 6):
 * the three delete mutations, and the Invite link's URL, which no tool may build or return.
 */
const WRITE_VALUES = [
  "addNameOnlyMember",
  "removeMember",
  "markMemberLeft",
  "bringBackMember",
  "createInviteLink",
  "turnOffInviteLink",
  "createCollection",
  "updateCollection",
  "confirmSlip",
  "rejectSlip",
  "recordPoolExpense",
  "updatePoolExpense",
  "recordSideExpense",
  "updateSideExpense",
  "startSettlement",
  "markTransferSent",
  // SUC-89 (record-origin.ts): the database as an AI connection gets it, the AI call the registry runs
  // every write tool as (on nothing else), and the once-per-call add.
  "throughAiApp",
  "asAiCall",
  "addOnce",
  // SUC-89, the new tools: the Itinerary's add or edit and its delete (never moveItineraryItem), and an
  // Advance's add (never its edit, delete, approve, reject or repayment).
  "saveItineraryItem",
  "deleteItineraryItem",
  "recordAdvance",
];
const allowedFromData = (name: string) => DATA_VALUES.test(name) || WRITE_VALUES.includes(name);
const isData = (from: string) => /(^|\/)data\//.test(from);

type Import = { file: string; from: string; names: string[]; typeOnly: boolean; dynamic: boolean };

/** Every `import … from`, `export … from` and `import("…")` in a source, with the value names it takes. */
function importsOf(file: string, source: string): Import[] {
  const statics = [...source.matchAll(/(?:import|export)\s+(type\s+)?([\s\S]*?)\s+from\s+["']([^"']+)["']/g)].map(([, type, clause, from]) => ({
    file,
    from: from!,
    typeOnly: Boolean(type),
    dynamic: false,
    names: [...clause!.matchAll(/(?:^|[{,\s])(type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+[\w$]+)?/g)]
      .filter(([, inlineType]) => !inlineType)
      .map(([, , name]) => name!)
      .filter((name) => name !== "type"),
  }));
  const dynamics = [...source.matchAll(/import\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g)].map(([, from]) => ({ file, from: from!, typeOnly: false, dynamic: true, names: [] }));
  return [...statics, ...dynamics];
}

/** What the rules refuse in a set of imports: one line per breach. */
function breaches(imports: Import[]): string[] {
  return imports.flatMap((i) => [
    ...(BANNED_MODULES.some((re) => re.test(i.from)) ? [`${i.file}: ${i.from}`] : []),
    ...i.names.filter((n) => BANNED_NAMES.includes(n)).map((n) => `${i.file}: ${n}`),
    // A dynamic import's names can't be read, so the data layer only comes in statically.
    ...(i.dynamic && isData(i.from) ? [`${i.file}: import(${i.from})`] : []),
    ...(isData(i.from) && !i.typeOnly ? i.names.filter((n) => !allowedFromData(n)).map((n) => `${i.file}: ${n} from ${i.from}`) : []),
  ]);
}

const sources = readdirSync(DIR).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
const imports = sources.flatMap((file) => importsOf(file, readFileSync(join(DIR, file), "utf8")));

describe("src/server/mcp imports", () => {
  it("finds the modules it checks (the scan itself works)", () => {
    expect(sources).toEqual(expect.arrayContaining(["protocol.ts", "registry.ts", "tools.ts"]));
    expect(imports.some((i) => i.from === "../data/trips" && i.names.includes("listTripsFor"))).toBe(true);
  });

  it("catches each way in: import, export … from, dynamic import(), and the named gated reads", () => {
    const sample = [
      'import { getWalletRow } from "../data/pool-wallets";',
      'export { getPayeePromptPayFor } from "../data/account-promptpay";',
      'export * from "../data/db";',
      'const slips = await import("../data/slips");',
      'import { getSlipImageFor, getTripHomeFor } from "../data/slips";',
      'import type { TablesDB } from "node-appwrite";',
      'import { markTransferReceived, recordPayment, startSettlement } from "../data/settlement";',
    ].join("\n");
    expect(breaches(importsOf("sample.ts", sample))).toEqual([
      "sample.ts: getWalletRow",
      "sample.ts: getWalletRow from ../data/pool-wallets",
      "sample.ts: getPayeePromptPayFor",
      "sample.ts: ../data/db",
      "sample.ts: getSlipImageFor",
      "sample.ts: node-appwrite",
      "sample.ts: markTransferReceived from ../data/settlement",
      "sample.ts: recordPayment from ../data/settlement",
      "sample.ts: import(../data/slips)",
    ]);
  });

  it("src/server/mcp breaks none of them", () => {
    expect(breaches(imports)).toEqual([]);
  });

  it("no source file under src/server/mcp builds a client or names a table", () => {
    for (const file of sources) expect(readFileSync(join(DIR, file), "utf8")).not.toMatch(/new (TablesDB|Client|Users)\b|databaseId|tableId/);
  });
});
