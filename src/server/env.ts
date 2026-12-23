import "server-only";
import { z } from "zod";
import { PROMPTPAY_KEY_FORMAT } from "./crypto/promptpay-envelope";
import { assertStage } from "./stage";

/**
 * Server settings, one zod schema per integration. Nothing here has a NEXT_PUBLIC_ prefix: Appwrite is
 * called only from the server (ADR 0002), so none of these values belong in the browser bundle.
 * Each schema is read lazily, when its integration is used, so `next build` works without secrets.
 */

type EnvSource = Record<string, string | undefined>;

/** Parses `source` with `schema`. Errors name the missing or invalid variables, never their values. */
export function parseEnv<Schema extends z.ZodType>(schema: Schema, source: EnvSource = process.env): z.output<Schema> {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Missing or invalid server environment variables: ${names.join(", ")}`);
  }
  return parsed.data;
}

const appwriteEnvSchema = z.object({
  APPWRITE_ENDPOINT: z.url().default("https://sgp.cloud.appwrite.io/v1"),
  APPWRITE_PROJECT_ID: z.string().min(1),
  APPWRITE_API_KEY: z.string().min(1),
});

export type AppwriteEnv = z.output<typeof appwriteEnvSchema>;

/** Refuses the live project on the DEV site (stage.ts). */
export const readAppwriteEnv = (source: EnvSource = process.env): AppwriteEnv => {
  assertStage(source);
  return parseEnv(appwriteEnvSchema, source);
};

const lineLoginEnvSchema = z.object({
  // Trimmed: a value pasted into the Vercel dashboard with a trailing newline or space would otherwise
  // be sent as is, and LINE refuses the token exchange (invalid_client).
  LINE_LOGIN_CHANNEL_ID: z.string().trim().regex(/^\d+$/),
  LINE_LOGIN_CHANNEL_SECRET: z.string().trim().min(1),
});

export type LineLoginEnv = z.output<typeof lineLoginEnvSchema>;

const appOriginEnvSchema = z.object({
  APP_ORIGIN: z.url().default("https://trippuan.vercel.app"),
});

/**
 * The site's own origin, for links we hand out (the Invite link). Fixed in config rather than taken
 * from request headers, which the caller controls. Not secret, but server only.
 */
export const readAppOriginEnv = (source?: EnvSource): z.output<typeof appOriginEnvSchema> => parseEnv(appOriginEnvSchema, source);

const lineAddFriendEnvSchema = z.object({
  // The bot's add-friend link from LINE Official Account Manager (Gain friends > Add friend button),
  // such as https://lin.ee/AbCd123. Not secret. Blank or anything that isn't a LINE link means "none":
  // /welcome then offers sign-in only and the closed-Trip card keeps its one button.
  LINE_ADD_FRIEND_URL: z
    .string()
    .trim()
    .regex(/^https:\/\/(lin\.ee|line\.me)\/[A-Za-z0-9@%._~/?=&-]+$/)
    .optional()
    .catch(undefined),
});

/** The bot's add-friend link, or null when it isn't set (launch plan, Dec 2026). Server only. */
export const readLineAddFriendUrl = (source?: EnvSource): string | null =>
  parseEnv(lineAddFriendEnvSchema, source).LINE_ADD_FRIEND_URL ?? null;

/** LINE Login channel settings, read only when someone signs in. */
export const readLineLoginEnv = (source?: EnvSource): LineLoginEnv => parseEnv(lineLoginEnvSchema, source);

const lineBotEnvSchema = z
  .object({
    LINE_CHANNEL_SECRET: z.string().min(1),
    LINE_CHANNEL_ACCESS_TOKEN: z.string().min(1),
    // Not a secret: it is part of every link the bot sends. Kept under the name already set on Vercel;
    // only the server reads it. Blank or malformed means "no LIFF": links go to the website instead.
    NEXT_PUBLIC_LIFF_ID: z.string().regex(/^\d+-[A-Za-z0-9]+$/).optional().catch(undefined),
  })
  .transform((env) => ({
    channelSecret: env.LINE_CHANNEL_SECRET,
    channelAccessToken: env.LINE_CHANNEL_ACCESS_TOKEN,
    liffId: env.NEXT_PUBLIC_LIFF_ID,
  }));

export type LineBotEnv = z.output<typeof lineBotEnvSchema>;

/**
 * LINE Messaging API channel (the bot), read when the webhook is called or a push is sent. On the DEV
 * site it is refused with the live database, so the DEV bot never gets a live person's or group's ID.
 */
export const readLineBotEnv = (source: EnvSource = process.env): LineBotEnv => {
  assertStage(source);
  return parseEnv(lineBotEnvSchema, source);
};

/** The one minimum for CRON_SECRET, for every scheduled job. Shorter counts as unset. */
export const CRON_SECRET_MIN_LENGTH = 32;

const cronEnvSchema = z.object({
  // Vercel Cron sends it as "Authorization: Bearer <CRON_SECRET>".
  CRON_SECRET: z.string().min(CRON_SECRET_MIN_LENGTH),
});

/** The shared secret that guards the scheduled jobs (reminders, Slip drafts), read when a job is called. */
export const readCronEnv = (source?: EnvSource): z.output<typeof cronEnvSchema> => parseEnv(cronEnvSchema, source);

const promptPayKeyEnvSchema = z.object({
  // SUC-53: 32 random bytes as 64 hex characters (`openssl rand -hex 32`). Unset or blank: in dev and
  // Preview, PromptPay IDs are saved unencrypted (promptpay-cipher.ts warns once); in Production, saving
  // one is refused. Set but malformed: refused everywhere, so a typo never quietly turns encryption off.
  PROMPTPAY_KEY: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined)
    .pipe(
      z
        .string()
        .regex(PROMPTPAY_KEY_FORMAT)
        .transform((hex) => Buffer.from(hex, "hex"))
        .optional(),
    ),
  // Set by Vercel: "production", "preview" or "development"; unset locally. In Production a missing
  // PROMPTPAY_KEY is refused (security, #187): numbers are never saved plain there.
  VERCEL_ENV: z.string().optional(),
  // SUC-60: exactly "on" (as LIFF_SIGN_IN), anything else is off. Not secret, server only. On, a stored
  // PromptPay ID that is still plain digits is refused instead of read: turn it on in Production only
  // after scripts/encrypt-promptpay-ids.mjs has converted every one (promptpay-cipher.ts).
  PROMPTPAY_STRICT: z
    .string()
    .optional()
    .transform((value) => value === "on"),
});

/** The key that encrypts PromptPay IDs at rest, and the strict switch: read each time an ID is written or read. */
export const readPromptPayKeyEnv = (source?: EnvSource): z.output<typeof promptPayKeyEnvSchema> => parseEnv(promptPayKeyEnvSchema, source);
