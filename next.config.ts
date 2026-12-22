import type { NextConfig } from "next";
import { ENFORCED_BASELINE_HEADERS } from "./src/server/security/csp";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // The Content-Security-Policy lives in one module; the proxy sends the full policy with its nonce.
  ...ENFORCED_BASELINE_HEADERS,
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // THROWAWAY (UI walk branch, never merge)
  typescript: { ignoreBuildErrors: true },
  // AGENTS.md is written by the team; stop `next dev` from adding its own block on every start.
  agentRules: false,
  experimental: {
    // A Slip is compressed in the browser to well under 1.5 MB; the server refuses more (SUC-12).
    serverActions: { bodySizeLimit: "2mb" },
  },
  // The Slip QR reader reads its WebAssembly from node_modules at run time, never from a CDN. Ship it
  // with every function that takes in Slips: the app's send, and the bot (SUC-17).
  serverExternalPackages: ["zxing-wasm"],
  outputFileTracingIncludes: {
    "/trips/[tripId]/collections/[collectionId]/slip": ["./node_modules/zxing-wasm/dist/reader/zxing_reader.wasm"],
    "/api/line/webhook": ["./node_modules/zxing-wasm/dist/reader/zxing_reader.wasm"],
    // The browser reads the Money holder's own QR on the device (SUC-48), with the same file from here.
    "/api/qr-reader": ["./node_modules/zxing-wasm/dist/reader/zxing_reader.wasm"],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The invite token is in the path: never send it on in a Referer header (the later rule wins).
      { source: "/join/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      // The LIFF endpoint (SUC-42): an Invite link can carry its token in ?liff.state=/join/<token>.
      // Every response to / with liff.state: the client entry, the proxy's redirect and sign-in.
      { source: "/", has: [{ type: "query", key: "liff.state" }], headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
};

export default nextConfig;
