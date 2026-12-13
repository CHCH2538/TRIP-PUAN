import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseEnv, readAppOriginEnv, readAppwriteEnv, readLineAddFriendUrl, readLineBotEnv, readLineLoginEnv, readPromptPayKeyEnv } from "./env";

describe("readAppOriginEnv", () => {
  it("defaults to the production site and refuses a non-URL", () => {
    expect(readAppOriginEnv({}).APP_ORIGIN).toBe("https://trippuan.vercel.app");
    expect(readAppOriginEnv({ APP_ORIGIN: "http://localhost:3000" }).APP_ORIGIN).toBe("http://localhost:3000");
    expect(() => readAppOriginEnv({ APP_ORIGIN: "not a url" })).toThrow(/APP_ORIGIN/);
  });

  it("ignores a NEXT_PUBLIC_ name: the origin is read on the server only", () => {
    expect(readAppOriginEnv({ NEXT_PUBLIC_APP_ORIGIN: "https://evil.example" }).APP_ORIGIN).toBe("https://trippuan.vercel.app");
  });
});

describe("readLineAddFriendUrl", () => {
  it("is the bot's LINE add-friend link, trimmed", () => {
    expect(readLineAddFriendUrl({ LINE_ADD_FRIEND_URL: " https://lin.ee/AbCd123 \n" })).toBe("https://lin.ee/AbCd123");
    expect(readLineAddFriendUrl({ LINE_ADD_FRIEND_URL: "https://line.me/R/ti/p/@123abcde" })).toBe("https://line.me/R/ti/p/@123abcde");
  });

  it("is null when unset, blank, or not a LINE https link, so no button points anywhere else", () => {
    expect(readLineAddFriendUrl({})).toBeNull();
    expect(readLineAddFriendUrl({ LINE_ADD_FRIEND_URL: "" })).toBeNull();
    expect(readLineAddFriendUrl({ LINE_ADD_FRIEND_URL: "http://lin.ee/AbCd123" })).toBeNull();
    expect(readLineAddFriendUrl({ LINE_ADD_FRIEND_URL: "https://lin.ee.evil.example/x" })).toBeNull();
    expect(readLineAddFriendUrl({ LINE_ADD_FRIEND_URL: "javascript:alert(1)" })).toBeNull();
  });
});

describe("parseEnv", () => {
  it("names missing variables without echoing any values", () => {
    const schema = z.object({ A_URL: z.url(), B_KEY: z.string().min(1) });
    expect(() => parseEnv(schema, { A_URL: "not-a-url-secret" })).toThrow(/A_URL, B_KEY/);
    expect(() => parseEnv(schema, { A_URL: "not-a-url-secret" })).not.toThrow(/not-a-url-secret/);
  });
});

describe("readAppwriteEnv", () => {
  it("defaults the endpoint to the Singapore region", () => {
    const env = readAppwriteEnv({ APPWRITE_PROJECT_ID: "p", APPWRITE_API_KEY: "k" });
    expect(env.APPWRITE_ENDPOINT).toBe("https://sgp.cloud.appwrite.io/v1");
  });

  it("ignores the old NEXT_PUBLIC_ names, so a half-done rename fails loudly", () => {
    expect(() =>
      readAppwriteEnv({ NEXT_PUBLIC_APPWRITE_PROJECT_ID: "p", APPWRITE_API_KEY: "k" }),
    ).toThrow(/APPWRITE_PROJECT_ID/);
  });
});

describe("readLineLoginEnv", () => {
  it("trims a value pasted with a trailing newline or spaces", () => {
    expect(readLineLoginEnv({ LINE_LOGIN_CHANNEL_ID: " 1650000000\n", LINE_LOGIN_CHANNEL_SECRET: "fake-secret \n" })).toEqual({
      LINE_LOGIN_CHANNEL_ID: "1650000000",
      LINE_LOGIN_CHANNEL_SECRET: "fake-secret",
    });
  });

  it("needs a numeric channel ID and a secret", () => {
    expect(readLineLoginEnv({ LINE_LOGIN_CHANNEL_ID: "1650000000", LINE_LOGIN_CHANNEL_SECRET: "s" })).toEqual({
      LINE_LOGIN_CHANNEL_ID: "1650000000",
      LINE_LOGIN_CHANNEL_SECRET: "s",
    });
    expect(() => readLineLoginEnv({ LINE_LOGIN_CHANNEL_ID: "abc-secret" })).toThrow(
      /LINE_LOGIN_CHANNEL_ID, LINE_LOGIN_CHANNEL_SECRET/,
    );
  });
});

describe("readLineBotEnv", () => {
  const base = { LINE_CHANNEL_SECRET: "fake-secret", LINE_CHANNEL_ACCESS_TOKEN: "fake-token" };

  it("needs the channel secret and access token, naming them without their values", () => {
    expect(() => readLineBotEnv({ LINE_CHANNEL_SECRET: "fake-secret" })).toThrow(/LINE_CHANNEL_ACCESS_TOKEN/);
    expect(() => readLineBotEnv({ LINE_CHANNEL_SECRET: "fake-secret" })).not.toThrow(/fake-secret/);
  });

  it("reads an optional LIFF ID and drops a blank or malformed one", () => {
    expect(readLineBotEnv(base).liffId).toBeUndefined();
    expect(readLineBotEnv({ ...base, NEXT_PUBLIC_LIFF_ID: "" }).liffId).toBeUndefined();
    expect(readLineBotEnv({ ...base, NEXT_PUBLIC_LIFF_ID: "../evil" }).liffId).toBeUndefined();
    expect(readLineBotEnv({ ...base, NEXT_PUBLIC_LIFF_ID: "1234567890-AbCdEfGh" }).liffId).toBe("1234567890-AbCdEfGh");
  });
});

describe("readPromptPayKeyEnv (SUC-53)", () => {
  // Made here, per run: no key value is ever written down.
  const hex = randomBytes(32).toString("hex");

  it("reads a 64-hex-character key as 32 bytes, trimmed", () => {
    expect(readPromptPayKeyEnv({ PROMPTPAY_KEY: `${hex}\n` }).PROMPTPAY_KEY).toEqual(Buffer.from(hex, "hex"));
  });

  it("unset or blank means no key", () => {
    expect(readPromptPayKeyEnv({}).PROMPTPAY_KEY).toBeUndefined();
    expect(readPromptPayKeyEnv({ PROMPTPAY_KEY: "  " }).PROMPTPAY_KEY).toBeUndefined();
  });

  it("refuses a key of the wrong length or not hex, naming the variable but never the value", () => {
    for (const bad of [hex.slice(2), `${hex}00`, `${hex.slice(1)}z`]) {
      expect(() => readPromptPayKeyEnv({ PROMPTPAY_KEY: bad })).toThrow(/PROMPTPAY_KEY/);
      expect(() => readPromptPayKeyEnv({ PROMPTPAY_KEY: bad })).not.toThrow(bad);
    }
  });

  it("PROMPTPAY_STRICT (SUC-60) is on only for exactly \"on\": unset, blank or anything else is off", () => {
    expect(readPromptPayKeyEnv({ PROMPTPAY_STRICT: "on" }).PROMPTPAY_STRICT).toBe(true);
    for (const off of [undefined, "", "off", "ON", "On", " on", "on\n", "true", "1", "yes"]) {
      expect(readPromptPayKeyEnv({ PROMPTPAY_STRICT: off }).PROMPTPAY_STRICT).toBe(false);
    }
  });
});
