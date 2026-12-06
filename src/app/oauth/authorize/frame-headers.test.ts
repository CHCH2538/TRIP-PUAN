import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import nextConfig from "../../../../next.config";
import { proxy } from "@/proxy";
import { POLICY_HEADER } from "@/server/security/csp";

describe("/oauth/authorize can't be framed (SUC-29, clickjacking)", () => {
  it("the proxy policy sends frame-ancestors 'none', X-Frame-Options is DENY, and no later rule loosens them for /oauth", async () => {
    const response = proxy(new NextRequest(new URL("/oauth/authorize", "https://trippuan.example")));
    expect(response.headers.get(POLICY_HEADER)).toContain("frame-ancestors 'none'");

    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*")!;
    expect(all.headers.find((h) => h.key === "X-Frame-Options")?.value).toBe("DENY");
    const later = rules.filter((r) => r !== all && r.source.startsWith("/oauth"));
    for (const rule of later) for (const h of rule.headers) expect(["Content-Security-Policy", "X-Frame-Options"]).not.toContain(h.key);
  });
});
