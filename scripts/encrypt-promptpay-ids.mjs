// SUC-53: encrypts the PromptPay IDs still stored plain (rows saved before PROMPTPAY_KEY was set).
// By default a dry run: it only counts, and writes nothing. With --write it converts.
//
//   node --env-file=.env.local scripts/encrypt-promptpay-ids.mjs           (dry run: counts only)
//   node --env-file=.env.local scripts/encrypt-promptpay-ids.mjs --write   (converts)
//
// Needs APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, an APPWRITE_API_KEY with the rows read/write and
// columns read scopes, and, for --write, the same PROMPTPAY_KEY the app runs with. A dry run with
// PROMPTPAY_KEY also checks every encrypted value opens with it. Run --write only after the columns are
// widened (it checks) and the app has the key, so nothing writes plain behind it. Safe to run again.
// Prints counts and names only, never a number or the key.
// Once a dry run after --write shows 0 plain in every column, set PROMPTPAY_STRICT=on in Production and
// redeploy: the app then refuses any plain value instead of reading it (SUC-60).
import { Client, Query, TablesDB } from "node-appwrite";
import {
  convertPlainPromptPayIds,
  PROMPTPAY_COLUMNS,
  PROMPTPAY_KEY_FORMAT,
  SEALED_PROMPTPAY_ID_MAX_LENGTH,
  SEALED_TEXT_MAX_LENGTH,
} from "../src/server/crypto/promptpay-envelope.ts";
import { DATABASE_ID } from "../src/server/data/schema.ts";

const write = process.argv.includes("--write");
const { APPWRITE_ENDPOINT: endpoint, APPWRITE_PROJECT_ID: project, APPWRITE_API_KEY: apiKey } = process.env;
for (const [name, value] of Object.entries({ APPWRITE_ENDPOINT: endpoint, APPWRITE_PROJECT_ID: project, APPWRITE_API_KEY: apiKey })) {
  if (!value) throw new Error(`Missing ${name}`);
}
const hex = (process.env.PROMPTPAY_KEY ?? "").trim();
if (hex && !PROMPTPAY_KEY_FORMAT.test(hex)) throw new Error("PROMPTPAY_KEY is not 64 hex characters");
const key = hex ? Buffer.from(hex, "hex") : undefined;
if (write && !key) throw new Error("--write needs PROMPTPAY_KEY");

const db = new TablesDB(new Client().setEndpoint(endpoint).setProject(project).setKey(apiKey));

if (write) {
  for (const { tableId, key: field, holds } of PROMPTPAY_COLUMNS) {
    const column = await db.getColumn({ databaseId: DATABASE_ID, tableId, key: field });
    // ADR 0008: a column of text (a bank account name) holds a longer encrypted value than one of digits.
    const longest = holds === "text" ? SEALED_TEXT_MAX_LENGTH : SEALED_PROMPTPAY_ID_MAX_LENGTH;
    if (typeof column.size !== "number" || column.size < longest) {
      throw new Error(`${tableId}.${field} is too short for an encrypted value: widen it first (scripts/setup-appwrite.mjs)`);
    }
  }
}

console.log(write ? "Converting plain PromptPay IDs…" : "Dry run (counts only; --write converts)…");
const results = await convertPlainPromptPayIds({ db, query: Query, databaseId: DATABASE_ID, key, write });
for (const c of results) {
  console.log(
    `${c.column}: ${c.rows} rows, ${c.empty} empty, ${c.plain} plain, ${c.encrypted} encrypted` +
      (key ? ` (${c.unreadable} not opening with this key)` : "") +
      (write ? `, ${c.converted} converted, ${c.changedMeanwhile} changed meanwhile (left; run again)` : ""),
  );
}
if (results.some((c) => c.unreadable > 0)) process.exitCode = 1;
