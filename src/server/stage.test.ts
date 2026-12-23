import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { readAppwriteEnv, readLineBotEnv } from "./env";
import { assertStage, devSettingsProblems, LIVE } from "./stage";

const appwrite = (projectId: string) => ({ APPWRITE_PROJECT_ID: projectId, APPWRITE_API_KEY: "k" });
const bot = { LINE_CHANNEL_SECRET: "s", LINE_CHANNEL_ACCESS_TOKEN: "t" };

describe("the DEV site and the live database (SUC-115)", () => {
  it("knows the live app by the IDs the repo already uses", () => {
    expect(readFileSync(".env.example", "utf8")).toContain(`APPWRITE_PROJECT_ID=${LIVE.appwriteProjectId}`);
    expect(readFileSync(".github/workflows/deploy.yml", "utf8")).toContain(`VERCEL_PROJECT_ID: ${LIVE.vercelProjectId}`);
  });

  it("the DEV site can use neither the database nor the bot while it points at the live project", () => {
    const source = { APP_STAGE: "dev", ...appwrite(LIVE.appwriteProjectId), ...bot };
    expect(() => readAppwriteEnv(source)).toThrow(/live Appwrite project/);
    expect(() => readLineBotEnv(source)).toThrow(/live Appwrite project/);
    expect(() => assertStage({ APP_STAGE: " dev ", APPWRITE_PROJECT_ID: `${LIVE.appwriteProjectId}\n` })).toThrow();
  });

  it("changes nothing for the live app, Previews and local work, which have no APP_STAGE", () => {
    expect(readAppwriteEnv(appwrite(LIVE.appwriteProjectId)).APPWRITE_PROJECT_ID).toBe(LIVE.appwriteProjectId);
    expect(readLineBotEnv({ ...appwrite(LIVE.appwriteProjectId), ...bot }).channelAccessToken).toBe("t");
  });

  it("the DEV site works with its own database", () => {
    expect(readAppwriteEnv({ APP_STAGE: "dev", ...appwrite("devproject") }).APPWRITE_PROJECT_ID).toBe("devproject");
  });
});

describe("devSettingsProblems", () => {
  const good = { APP_STAGE: "dev", APP_ORIGIN: "https://trippuan-dev.vercel.app", APPWRITE_PROJECT_ID: "devproject" };
  const expected = { appwriteProjectId: "devproject", vercelProjectId: "prj_dev" };

  it("passes a DEV site with its own database and address", () => {
    expect(devSettingsProblems(good, expected)).toEqual([]);
  });

  it.each([
    ["no stage", { ...good, APP_STAGE: undefined }, expected, /APP_STAGE/],
    ["the live address", { ...good, APP_ORIGIN: `${LIVE.origin}/` }, expected, /APP_ORIGIN/],
    ["no address, which means the live one", { ...good, APP_ORIGIN: undefined }, expected, /APP_ORIGIN/],
    ["another database than the deploy's", { ...good, APPWRITE_PROJECT_ID: "other" }, expected, /not the DEV database/],
    ["the live database", { ...good, APPWRITE_PROJECT_ID: LIVE.appwriteProjectId }, { ...expected, appwriteProjectId: LIVE.appwriteProjectId }, /live database/],
    ["the live site", good, { ...expected, vercelProjectId: LIVE.vercelProjectId }, /live site/],
    ["no project IDs at all", good, { appwriteProjectId: undefined, vercelProjectId: undefined }, /missing/],
  ])("stops on %s", (_name, settings, want, message) => {
    expect(devSettingsProblems(settings, want).join("\n")).toMatch(message);
  });
});
