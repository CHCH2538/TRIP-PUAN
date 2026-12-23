/**
 * The live app and the DEV site (SUC-115, ADR 0015). The DEV site is its own Vercel project with
 * APP_STAGE=dev, and it must never use the live database: every person and group its bot can write to
 * comes from the database, so with its own database it can only reach the people who test it.
 *
 * Plain data and one check, no imports: scripts load this file with Node's type stripping.
 */

/** None of these is a secret: they are in .env.example, deploy.yml and every link we send. */
export const LIVE = {
  appwriteProjectId: "6b118ea8001bf5261b4b",
  vercelProjectId: "prj_ISyRUqh7yELP1ukm4qJIyztpSaTe",
  origin: "https://trippuan.vercel.app",
} as const;

/** Throws on the DEV site when it is pointed at the live database. Does nothing anywhere else. */
export function assertStage(source: Record<string, string | undefined>): void {
  if (source.APP_STAGE?.trim() === "dev" && source.APPWRITE_PROJECT_ID?.trim() === LIVE.appwriteProjectId) {
    throw new Error("The DEV site is set to the live Appwrite project. Refused.");
  }
}

/** What is wrong with the DEV site's readable settings, or an empty list. The DEV deploy stops on any. */
export function devSettingsProblems(settings: Record<string, string | undefined>, expected: { appwriteProjectId: string | undefined; vercelProjectId: string | undefined }): string[] {
  const problems: string[] = [];
  if (!expected.vercelProjectId || expected.vercelProjectId === LIVE.vercelProjectId) problems.push("VERCEL_PROJECT_ID is missing or is the live site");
  if (!expected.appwriteProjectId || expected.appwriteProjectId === LIVE.appwriteProjectId) problems.push("APPWRITE_PROJECT_ID (GitHub) is missing or is the live database");
  if (settings.APP_STAGE !== "dev") problems.push('APP_STAGE is not "dev" on the DEV site');
  if (!settings.APPWRITE_PROJECT_ID || settings.APPWRITE_PROJECT_ID !== expected.appwriteProjectId) problems.push("APPWRITE_PROJECT_ID on the DEV site is not the DEV database");
  // Unset, it falls back to the live address (env.ts), and the bot's links would open the live app.
  if (!settings.APP_ORIGIN || settings.APP_ORIGIN.replace(/\/+$/, "") === LIVE.origin) problems.push("APP_ORIGIN on the DEV site is missing or is the live address");
  return problems;
}
