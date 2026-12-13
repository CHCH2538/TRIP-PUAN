import { NextRequest } from "next/server";
import { getRedirectUrl, getRewrittenUrl, isRewrite } from "next/experimental/testing/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";
import { liffEndpointResponse } from "./server/liff-endpoint";
import { POLICY_HEADER } from "./server/security/csp";

const LIFF_ID = "1234567890-AbCdEfGh";
const IN_LINE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari Line/15.2.0 LIFF";
const BROWSER = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";

const endpoint = (state: string) => `https://trippuan.example/?liff.state=${encodeURIComponent(state)}`;
const request = (url: string, userAgent: string, cookie?: string) =>
  new NextRequest(url, { headers: { "user-agent": userAgent, ...(cookie ? { cookie } : {}) } });

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_LIFF_ID", LIFF_ID));
afterEach(() => vi.unstubAllEnvs());

describe("proxy: the LIFF endpoint, / with liff.state (SUC-42, ADR 0003)", () => {
  it("inside LINE: serves the client entry in place (no redirect, no sign-in, no cookie)", () => {
    const response = proxy(request(endpoint("/trips/t1/invite"), IN_LINE));
    expect(isRewrite(response)).toBe(true);
    expect(new URL(getRewrittenUrl(response)!).pathname).toBe("/liff-endpoint");
    expect(getRedirectUrl(response)).toBeNull();
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("inside LINE: the entry page gets the request headers it is given (SUC-58's CSP nonce rides on them)", () => {
    const requestHeaders = new Headers({ "x-nonce": "abc123" });
    const response = liffEndpointResponse(request(endpoint("/trips/t1/invite"), IN_LINE), requestHeaders);
    expect(response && isRewrite(response)).toBe(true);
    expect(response?.headers.get("x-middleware-request-x-nonce")).toBe("abc123");
  });

  it("inside LINE: the entry gets the CSP nonce, so Next can stamp its scripts", () => {
    const response = proxy(request(endpoint("/trips/t1/invite"), IN_LINE));
    expect(response.headers.get("x-middleware-request-content-security-policy")).toMatch(/'nonce-[^']+'/);
  });

  it.each([
    ["inside LINE (the entry)", IN_LINE],
    ["outside LINE (the redirect)", BROWSER],
  ])("%s: the response carries the Content-Security-Policy, with the nonce the page gets", (_case, userAgent) => {
    const response = proxy(request(endpoint("/trips/t1/invite"), userAgent));
    const policy = response.headers.get(POLICY_HEADER);
    expect(policy).toMatch(/script-src [^;]*'nonce-[^']+'/);
    if (userAgent === IN_LINE) expect(response.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
  });

  it("inside LINE, even with a target it won't follow: the entry sends that one to / itself", () => {
    const response = proxy(request(endpoint("//evil.example"), IN_LINE));
    expect(isRewrite(response)).toBe(true);
  });

  it("outside LINE: straight to the target, as before", () => {
    const response = proxy(request(endpoint("/trips/t1/invite"), BROWSER));
    expect(isRewrite(response)).toBe(false);
    expect(getRedirectUrl(response)).toBe("https://trippuan.example/trips/t1/invite");
  });

  it.each([
    ["unset", undefined],
    ["blank", ""],
    ["malformed", "../evil"],
  ])("inside LINE with the LIFF ID %s: straight to the target, as before", (_case, id) => {
    vi.stubEnv("NEXT_PUBLIC_LIFF_ID", id);
    const response = proxy(request(endpoint("/trips/t1/invite"), IN_LINE));
    expect(isRewrite(response)).toBe(false);
    expect(getRedirectUrl(response)).toBe("https://trippuan.example/trips/t1/invite");
  });

  it("outside LINE, a target it won't follow is never followed: / signs in as before", () => {
    const response = proxy(request(endpoint("//evil.example"), BROWSER));
    expect(new URL(getRedirectUrl(response)!).pathname).toBe("/sign-in");
  });

  it("only the site root is the endpoint: liff.state on any other path is just a query", () => {
    const response = proxy(request("https://trippuan.example/trips/t1?liff.state=%2Fx", IN_LINE));
    expect(isRewrite(response)).toBe(false);
    expect(new URL(getRedirectUrl(response)!).pathname).toBe("/sign-in");
  });

  it("/ without liff.state inside LINE is My Trips, behind sign-in as before", () => {
    const response = proxy(request("https://trippuan.example/", IN_LINE));
    expect(isRewrite(response)).toBe(false);
    expect(new URL(getRedirectUrl(response)!).pathname).toBe("/sign-in");
  });
});

describe("proxy: the landing page for a signed-out visitor at the site root (launch plan, Dec 2026)", () => {
  it("outside LINE, signed out: / goes to /welcome", () => {
    const response = proxy(request("https://trippuan.example/", BROWSER));
    expect(getRedirectUrl(response)).toBe("https://trippuan.example/welcome");
  });

  it("outside LINE, signed in: / is My Trips", () => {
    const response = proxy(request("https://trippuan.example/", BROWSER, "tp_session=s"));
    expect(getRedirectUrl(response)).toBeNull();
  });

  it("inside LINE, signed out: / still signs in straight away", () => {
    const response = proxy(request("https://trippuan.example/", IN_LINE));
    expect(new URL(getRedirectUrl(response)!).pathname).toBe("/sign-in");
  });

  it("with any query, / signs in as before, so the query is kept", () => {
    const response = proxy(request("https://trippuan.example/?from=x", BROWSER));
    const target = new URL(getRedirectUrl(response)!);
    expect(target.pathname).toBe("/sign-in");
    expect(target.searchParams.get("returnTo")).toBe("/?from=x");
  });

  it.each(["/welcome", "/privacy"])("%s opens with no session", (path) => {
    expect(getRedirectUrl(proxy(request(`https://trippuan.example${path}`, BROWSER)))).toBeNull();
    expect(getRedirectUrl(proxy(request(`https://trippuan.example${path}`, IN_LINE)))).toBeNull();
  });

  it("any other private page still signs in first", () => {
    const response = proxy(request("https://trippuan.example/trips/t1", BROWSER));
    expect(new URL(getRedirectUrl(response)!).pathname).toBe("/sign-in");
  });
});
