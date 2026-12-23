// Puts the keys for the DEV and PRD deploys where they belong (SUC-115, ADR 0015). The owner runs it,
// once for each, after making the accounts; it asks for each value and shows none of them again.
//
//   node scripts/setup-deploy.mjs dev    GitHub environment DEV, and the DEV site's settings on Vercel
//   node scripts/setup-deploy.mjs prd    GitHub environments PRD-schema-read and PRD-schema-write
//
// Needs `gh`, signed in as an admin of the repo. It deploys nothing, touches no database and never
// changes the PRD environment or the live Vercel project. Leave an answer blank to keep what is there,
// so it is safe to run again. Secrets go to `gh` on its standard input, never on a command line.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { LIVE } from "../src/server/stage.ts";

const REPO = "CHCH2538/TRIP-PUAN";
const APPWRITE_ENDPOINT = "https://sgp.cloud.appwrite.io/v1";
const stage = process.argv[2];
if (stage !== "dev" && stage !== "prd") throw new Error("Say which: dev or prd");
if (!process.stdin.isTTY) throw new Error("Run this in a terminal: it asks for keys");

let hidden = false;
const screen = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const terminal = createInterface({ input: process.stdin, output: screen, terminal: true });

/** Asks until the answer is blank or passes `check` (which returns what is wrong). */
async function ask(label, { secret = false, check = () => null } = {}) {
  for (;;) {
    // The terminal redraws its own prompt on every key, so a hidden question writes the label itself.
    if (secret) process.stdout.write(`${label} (hidden): `);
    hidden = secret;
    const answer = (await terminal.question(secret ? "" : `${label}: `)).trim();
    hidden = false;
    if (secret) process.stdout.write("\n");
    const wrong = answer ? check(answer) : null;
    if (!wrong) return answer;
    console.log(`  ${wrong}. Try again, or leave it blank.`);
  }
}

const gh = (args, input) => execFileSync("gh", args, { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const matches = (pattern, hint) => (value) => (pattern.test(value) ? null : hint);
const noSpaces = matches(/^\S+$/, "It should be one piece, with no spaces");

/** An environment that only `branch` may use, with the owner's approval if `reviewer` is given. */
function environment(name, branch, reviewer) {
  const body = { deployment_branch_policy: { protected_branches: false, custom_branch_policies: true }, prevent_self_review: false, reviewers: reviewer ? [{ type: "User", id: reviewer }] : null };
  gh(["api", "-X", "PUT", `repos/${REPO}/environments/${name}`, "--input", "-"], JSON.stringify(body));
  const path = `repos/${REPO}/environments/${name}/deployment-branch-policies`;
  const allowed = JSON.parse(gh(["api", path])).branch_policies.map((p) => p.name);
  if (!allowed.includes(branch)) gh(["api", "-X", "POST", path, "-f", `name=${branch}`]);
  const others = allowed.filter((b) => b !== branch);
  if (others.length > 0) throw new Error(`${name} also allows ${others.join(", ")}. Remove that in GitHub's settings, then run this again.`);
  console.log(`  GitHub environment ${name}: only ${branch}${reviewer ? ", waits for your approval" : ""}`);
}

function secret(env, name, value) {
  if (!value) return console.log(`  ${env} ${name}: left as it is`);
  gh(["secret", "set", name, "--env", env, "--repo", REPO], value);
  console.log(`  ${env} ${name}: set`);
}

function variable(env, name, value) {
  if (!value) return console.log(`  ${env} ${name}: left as it is`);
  gh(["variable", "set", name, "--env", env, "--repo", REPO, "--body", value]);
  console.log(`  ${env} ${name}: set`);
}

async function vercel(token, path, init = {}) {
  const response = await fetch(`https://api.vercel.com${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } });
  if (!response.ok) throw new Error(`Vercel answered ${response.status} for ${path.split("?")[0]}`);
  return response.json();
}

async function confirm(question) {
  if ((await ask(`${question} Type yes to go on`)) !== "yes") throw new Error("Stopped. Nothing was set.");
}

async function dev() {
  console.log("DEV: made-up Trips only. Every value here comes from a DEV account, never the live one.\n");
  const vercelProject = await ask("Vercel: DEV project ID (prj_...)", { check: (v) => (v === LIVE.vercelProjectId ? "That is the live site" : matches(/^prj_\w+$/, "It starts with prj_")(v)) });
  const vercelToken = await ask("Vercel: token limited to the DEV project", { secret: true, check: noSpaces });
  if (!vercelProject || !vercelToken) throw new Error("The DEV project ID and its token are both needed. Nothing was set.");
  const appwriteProject = await ask("Appwrite: DEV project ID", { check: (v) => (v === LIVE.appwriteProjectId ? "That is the live database" : matches(/^[a-zA-Z0-9][\w.-]{0,35}$/, "It doesn't look like a project ID")(v)) });
  const appKey = await ask("Appwrite: DEV key for the app", { secret: true, check: noSpaces });
  const schemaKey = await ask("Appwrite: DEV key for the deploy", { secret: true, check: (v) => (v === appKey ? "That is the app's key" : noSpaces(v)) });
  const loginId = await ask("LINE Login DEV: Channel ID", { check: matches(/^\d+$/, "It is digits only") });
  const loginSecret = await ask("LINE Login DEV: Channel secret", { secret: true, check: noSpaces });
  const liffId = await ask("LINE Login DEV: LIFF ID", { check: (v) => (loginId && v.split("-")[0] !== loginId ? "It should start with the DEV Channel ID" : matches(/^\d+-[A-Za-z0-9]+$/, "It looks like 1234567890-AbCdEfGh")(v)) });
  const botSecret = await ask("LINE bot DEV: Channel secret", { secret: true, check: noSpaces });
  const botToken = await ask("LINE bot DEV: Channel access token", { secret: true, check: noSpaces });

  // Before anything is set: is the token really the DEV bot's, and is the project really the DEV one?
  if (botToken) {
    const response = await fetch("https://api.line.me/v2/bot/info", { headers: { Authorization: `Bearer ${botToken}` } });
    if (!response.ok) throw new Error(`LINE refused the bot token (${response.status}). Nothing was set.`);
    const bot = await response.json();
    if (!/\bDEV\b/i.test(bot.displayName)) throw new Error(`That token belongs to "${bot.displayName}". The DEV bot's name must contain DEV. Nothing was set.`);
    console.log(`\nBot: ${bot.displayName} (${bot.basicId})`);
  }
  const project = await vercel(vercelToken, `/v9/projects/${vercelProject}`);
  const domains = (await vercel(vercelToken, `/v9/projects/${vercelProject}/domains`)).domains.map((d) => d.name);
  const host = domains.find((d) => d.endsWith(".vercel.app") && d !== new URL(LIVE.origin).host);
  if (project.id === LIVE.vercelProjectId || domains.includes(new URL(LIVE.origin).host) || !host) throw new Error("That is not a DEV project with its own vercel.app address. Nothing was set.");
  const origin = `https://${host}`;
  console.log(`Site: ${origin}`);
  await confirm("\nSet these on GitHub and on the DEV site?");

  environment("DEV", "DEV");
  variable("DEV", "VERCEL_PROJECT_ID", vercelProject);
  secret("DEV", "VERCEL_TOKEN", vercelToken);
  variable("DEV", "APPWRITE_PROJECT_ID", appwriteProject);
  secret("DEV", "APPWRITE_SCHEMA_KEY", schemaKey);

  const { envs } = await vercel(vercelToken, `/v9/projects/${vercelProject}/env`);
  const has = new Set(envs.filter((e) => e.target?.includes("production")).map((e) => e.key));
  // Made here and never shown. PROMPTPAY_KEY is never replaced: saved numbers would not open again.
  const made = (key) => (has.has(key) ? "" : randomBytes(32).toString("hex"));
  const settings = [
    ["APP_STAGE", "dev"],
    ["APP_ORIGIN", origin],
    ["APPWRITE_ENDPOINT", APPWRITE_ENDPOINT],
    ["APPWRITE_PROJECT_ID", appwriteProject],
    ["NEXT_PUBLIC_LIFF_ID", liffId],
    ["LINE_LOGIN_CHANNEL_ID", loginId],
    ["APPWRITE_API_KEY", appKey, true],
    ["LINE_LOGIN_CHANNEL_SECRET", loginSecret, true],
    ["LINE_CHANNEL_SECRET", botSecret, true],
    ["LINE_CHANNEL_ACCESS_TOKEN", botToken, true],
    ["CRON_SECRET", made("CRON_SECRET"), true],
    ["PROMPTPAY_KEY", made("PROMPTPAY_KEY"), true],
  ];
  for (const [key, value, isSecret] of settings) {
    if (!value) {
      console.log(`  DEV site ${key}: ${has.has(key) ? "left as it is" : "NOT SET"}`);
      continue;
    }
    await vercel(vercelToken, `/v10/projects/${vercelProject}/env?upsert=true`, {
      method: "POST",
      body: JSON.stringify({ key, value, type: isSecret ? "sensitive" : "encrypted", target: ["production"] }),
    });
    console.log(`  DEV site ${key}: set`);
  }
  console.log(`\nDone. For the LINE consoles:\n  Login callback URL  ${origin}/auth/line/callback\n  LIFF endpoint URL   ${origin}\n  Bot webhook URL     ${origin}/api/line/webhook`);
}

async function prd() {
  console.log("PRD: two new keys from the LIVE Appwrite project. The PRD environment itself is not touched.\n");
  const readKey = await ask("Appwrite live: key that can only read the schema", { secret: true, check: noSpaces });
  const writeKey = await ask("Appwrite live: key that can add to the schema", { secret: true, check: (v) => (v === readKey ? "That is the read-only key" : noSpaces(v)) });
  const owner = JSON.parse(gh(["api", "user"]));
  await confirm(`\nMake PRD-schema-read and PRD-schema-write, with approval by ${owner.login}?`);
  environment("PRD-schema-read", "PRD");
  variable("PRD-schema-read", "APPWRITE_PROJECT_ID", LIVE.appwriteProjectId);
  secret("PRD-schema-read", "APPWRITE_SCHEMA_KEY", readKey);
  environment("PRD-schema-write", "PRD", owner.id);
  variable("PRD-schema-write", "APPWRITE_PROJECT_ID", LIVE.appwriteProjectId);
  secret("PRD-schema-write", "APPWRITE_SCHEMA_KEY", writeKey);
  console.log("\nDone. Nothing uses these until the live branch is named PRD.");
}

try {
  await (stage === "dev" ? dev() : prd());
} catch (error) {
  hidden = false;
  // gh's own message can help and holds no secret: those went in on its standard input.
  console.error(`\n${error.stderr ? `gh: ${String(error.stderr).trim()}` : error.message}`);
  process.exitCode = 1;
} finally {
  terminal.close();
}
