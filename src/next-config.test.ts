import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

/** The Referrer-Policy Next sends for a request: the last matching rule wins, as in Next itself. */
async function referrerPolicyFor(pathname: string, query: Record<string, string> = {}): Promise<string | undefined> {
  const rules = (await nextConfig.headers?.()) ?? [];
  let policy: string | undefined;
  for (const rule of rules) {
    const source = new RegExp(`^${rule.source.replace(/\/:path\*$/, "(?:/.*)?")}$`);
    if (!source.test(pathname)) continue;
    if (rule.has?.some((condition) => condition.type === "query" && !(condition.key in query))) continue;
    policy = rule.headers.find((header) => header.key === "Referrer-Policy")?.value ?? policy;
  }
  return policy;
}

describe("Referrer-Policy", () => {
  it("never sends liff.state on in a Referer from the LIFF endpoint: Invite links may carry their token there", async () => {
    expect(await referrerPolicyFor("/", { "liff.state": "/join/k7q2" })).toBe("no-referrer");
  });

  it("covers a switch-on Invite link (SUC-44) end to end: the endpoint it opens, and the join page it goes on to", async () => {
    const token = "K7Q2abcdefghijklmnopqrstuvwxyz_-";
    // https://liff.line.me/<LIFF ID>/join/<token> opens /?liff.state=/join/<token>; the client entry
    // keeps that URL (canonicalised, still / with liff.state) until the SDK moves on to /join/<token>.
    const opened = new URL(`https://trippuan.example/?liff.state=${encodeURIComponent(`/join/${token}`)}`);
    expect(await referrerPolicyFor(opened.pathname, Object.fromEntries(opened.searchParams))).toBe("no-referrer");
    expect(await referrerPolicyFor(`/join/${token}`)).toBe("no-referrer");
  });

  it("never sends an invite token on from /join/*", async () => {
    expect(await referrerPolicyFor("/join/k7q2")).toBe("no-referrer");
  });

  it("is the site default everywhere else, / without liff.state included", async () => {
    expect(await referrerPolicyFor("/")).toBe("strict-origin-when-cross-origin");
    expect(await referrerPolicyFor("/trips/t1")).toBe("strict-origin-when-cross-origin");
  });
});
