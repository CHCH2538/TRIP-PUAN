// Runs in the DEV deploy, after `vercel pull` (SUC-115): stops it unless the DEV site is really DEV.
// Reads only settings that are not secret, and prints names, never values.
//
//   node scripts/check-dev-settings.mjs .vercel/.env.production.local
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { devSettingsProblems } from "../src/server/stage.ts";

const problems = devSettingsProblems(parseEnv(readFileSync(process.argv[2], "utf8")), {
  appwriteProjectId: process.env.APPWRITE_PROJECT_ID,
  vercelProjectId: process.env.VERCEL_PROJECT_ID,
});
for (const problem of problems) console.error(`STOPPED  ${problem}`);
if (problems.length > 0) process.exit(1);
console.log("The DEV site uses its own database and address.");
