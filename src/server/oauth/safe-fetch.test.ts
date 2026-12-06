import http from "node:http";
import net, { type AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FetchRefused,
  isPublicAddress,
  isPublicHostName,
  pinnedGet,
  pinnedLookup,
  pinnedRequestOptions,
  resolvePublicAddress,
  safeFetch,
  type ResolvedAddress,
} from "./safe-fetch";

// Public addresses for the "allowed" cases (well-known public resolvers). Nothing here connects to them.
const PUBLIC_V4 = "8.8.8.8";
const PUBLIC_V6 = "2001:4860:4860::8888";

const refusal = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return error instanceof FetchRefused ? error.rule : `threw ${String(error)}`;
  }
  return "not refused";
};

const lookupOf =
  (...answers: Array<[string, number]>) =>
  async () =>
    answers.map(([address, family]) => ({ address, family }));

describe("isPublicAddress: one test per refused address class (ADR 0007 section 3)", () => {
  it.each([
    ["this network", "0.0.0.0"],
    ["this network, any host", "0.1.2.3"],
    ["loopback", "127.0.0.1"],
    ["loopback, anywhere in 127/8", "127.255.255.254"],
    ["private 10/8", "10.0.0.5"],
    ["private 172.16/12, first", "172.16.0.1"],
    ["private 172.16/12, last", "172.31.255.255"],
    ["private 192.168/16", "192.168.1.1"],
    ["link-local", "169.254.1.1"],
    ["cloud metadata", "169.254.169.254"],
    ["CGNAT, first", "100.64.0.1"],
    ["CGNAT, last", "100.127.255.255"],
    ["IETF protocol assignments", "192.0.0.8"],
    ["documentation 192.0.2/24", "192.0.2.10"],
    ["documentation 198.51.100/24", "198.51.100.10"],
    ["documentation 203.0.113/24", "203.0.113.10"],
    ["6to4 relay", "192.88.99.1"],
    ["benchmarking", "198.18.0.1"],
    ["benchmarking, second half", "198.19.255.255"],
    ["multicast", "224.0.0.1"],
    ["multicast, last", "239.255.255.255"],
    ["reserved", "240.0.0.1"],
    ["broadcast", "255.255.255.255"],
  ])("refuses IPv4 %s (%s)", (_class, address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each([
    ["unspecified", "::"],
    ["loopback", "::1"],
    ["IPv4-mapped loopback", "::ffff:127.0.0.1"],
    ["IPv4-mapped private", "::ffff:10.0.0.1"],
    ["IPv4-mapped cloud metadata", "::ffff:169.254.169.254"],
    ["IPv4-mapped, hex form", "::ffff:7f00:1"],
    ["IPv4-mapped public (still not taken: only a real IPv6 address is)", "::ffff:8.8.8.8"],
    ["IPv4-compatible (deprecated)", "::127.0.0.1"],
    ["NAT64 carrying a private address", "64:ff9b::a00:1"],
    ["NAT64, local use", "64:ff9b:1::1"],
    ["discard only", "100::1"],
    ["unique local (private) fc00::/7", "fc00::1"],
    ["unique local (private), fd", "fd12:3456:789a::1"],
    ["link-local", "fe80::1"],
    ["link-local with a zone", "fe80::1%eth0"],
    ["site-local (deprecated)", "fec0::1"],
    ["multicast", "ff02::1"],
    ["Teredo", "2001::1"],
    ["IETF protocol assignments", "2001:1ff::1"],
    ["documentation 2001:db8::/32", "2001:db8::1"],
    ["documentation 3fff::/20", "3fff:0:1::1"],
    ["6to4 carrying a private address", "2002:a00:1::1"],
    ["6to4 carrying loopback", "2002:7f00:1::1"],
    ["outside global unicast", "4000::1"],
  ])("refuses IPv6 %s (%s)", (_class, address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each([
    ["not an address", "example.com"],
    ["empty", ""],
    ["an address with a port", "8.8.8.8:443"],
    ["a decimal number", "2130706433"],
  ])("refuses %s", (_what, address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each([PUBLIC_V4, "1.1.1.1", "172.15.255.255", "172.32.0.1", "100.63.255.255", "100.128.0.1", "198.17.255.255", "223.255.255.255", PUBLIC_V6, "2606:4700:4700::1111", "2001:200::1"])(
    "takes the public address %s",
    (address) => {
      expect(isPublicAddress(address)).toBe(true);
    },
  );
});

describe("isPublicHostName", () => {
  it.each(["app.example", "trip-helper.example", "a.b.c.example", "xn--e1afmkfd.xn--p1ai"])("takes %s", (name) => {
    expect(isPublicHostName(name)).toBe(true);
  });

  it.each([
    ["an IPv4 address", "127.0.0.1"],
    ["a public IPv4 address", "8.8.8.8"],
    ["a bracketed IPv6 address", "[::1]"],
    ["a bare IPv6 address", "::1"],
    ["a single label", "localhost"],
    ["a single label (an intranet name)", "intranet"],
    ["a trailing dot", "claude.ai."],
    ["an empty label", "a..example"],
    ["upper case", "App.example"],
    ["an underscore", "a_b.example"],
    ["a label that starts with a hyphen", "-a.example"],
    ["non-ASCII (not in its xn-- form)", "bücher.example"],
    ["empty", ""],
    ["too long", `${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(63)}.example`],
  ])("refuses %s", (_what, name) => {
    expect(isPublicHostName(name)).toBe(false);
  });
});

describe("resolvePublicAddress", () => {
  it("returns the first address when every address is public", async () => {
    await expect(resolvePublicAddress("app.example", lookupOf([PUBLIC_V4, 4], [PUBLIC_V6, 6]))).resolves.toEqual({ address: PUBLIC_V4, family: 4 });
    await expect(resolvePublicAddress("app.example", lookupOf([PUBLIC_V6, 6]))).resolves.toEqual({ address: PUBLIC_V6, family: 6 });
  });

  it.each([
    ["loopback", "127.0.0.1", 4],
    ["private", "10.1.2.3", 4],
    ["cloud metadata", "169.254.169.254", 4],
    ["CGNAT", "100.64.0.1", 4],
    ["IPv6 loopback", "::1", 6],
    ["IPv6 private", "fd00::1", 6],
    ["IPv6 link-local", "fe80::1", 6],
    ["IPv4-mapped IPv6", "::ffff:10.0.0.1", 6],
  ])("refuses a name that resolves to %s", async (_class, address, family) => {
    expect(await refusal(resolvePublicAddress("app.example", lookupOf([address, family])))).toBe("address");
  });

  it("refuses the whole name when one of several addresses is not public, wherever it sits", async () => {
    expect(await refusal(resolvePublicAddress("app.example", lookupOf([PUBLIC_V4, 4], ["10.0.0.1", 4])))).toBe("address");
    expect(await refusal(resolvePublicAddress("app.example", lookupOf(["::1", 6], [PUBLIC_V4, 4])))).toBe("address");
  });

  it("refuses an answer whose family does not match its address", async () => {
    expect(await refusal(resolvePublicAddress("app.example", lookupOf([PUBLIC_V4, 6])))).toBe("address");
    expect(await refusal(resolvePublicAddress("app.example", lookupOf(["not-an-address", 4])))).toBe("address");
  });

  it("refuses a name that does not resolve", async () => {
    expect(await refusal(resolvePublicAddress("app.example", lookupOf()))).toBe("dns");
    expect(
      await refusal(
        resolvePublicAddress("app.example", async () => {
          throw new Error("ENOTFOUND");
        }),
      ),
    ).toBe("dns");
  });
});

describe("safeFetch", () => {
  const ok: (url: URL, pinned: ResolvedAddress, timeoutMs: number) => Promise<{ status: number; body: string }> = async () => ({ status: 200, body: '{"a":1}' });

  it("fetches a public host's document over the pinned address", async () => {
    const get = vi.fn(ok);
    const response = await safeFetch("https://app.example/client.json", { lookup: lookupOf([PUBLIC_V4, 4]), get });
    expect(await response.text()).toBe('{"a":1}');
    expect(get).toHaveBeenCalledWith(new URL("https://app.example/client.json"), { address: PUBLIC_V4, family: 4 }, expect.any(Number));
  });

  it("one deadline for the whole fetch: a resolver that never answers is a timeout, and a slow one leaves the request less time", async () => {
    const get = vi.fn(ok);
    const never = () => new Promise<never>(() => {});
    expect(await refusal(safeFetch("https://app.example/client.json", { lookup: never, get, timeoutMs: 60 }))).toBe("timeout");
    expect(get).not.toHaveBeenCalled();
    const slow = () => new Promise<Array<{ address: string; family: number }>>((resolve) => setTimeout(() => resolve([{ address: PUBLIC_V4, family: 4 }]), 100));
    await safeFetch("https://app.example/client.json", { lookup: slow, get, timeoutMs: 1000 });
    const left = get.mock.calls[0]![2];
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThanOrEqual(910);
  });

  it("DNS rebinding: the name is resolved once, and the connection uses the address that was checked", async () => {
    // A hostile resolver: a public address for the check, then our own network for every later question.
    const lookup = vi.fn().mockResolvedValueOnce([{ address: PUBLIC_V4, family: 4 }]).mockResolvedValue([{ address: "169.254.169.254", family: 4 }]);
    const get = vi.fn(ok);
    await safeFetch("https://rebind.example/client.json", { lookup, get });
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get.mock.calls[0]![1]).toEqual({ address: PUBLIC_V4, family: 4 });
  });

  it("makes no request at all when the name resolves to a refused address", async () => {
    const get = vi.fn(ok);
    expect(await refusal(safeFetch("https://app.example/client.json", { lookup: lookupOf(["169.254.169.254", 4]), get }))).toBe("address");
    expect(await refusal(safeFetch("https://app.example/client.json", { lookup: lookupOf(["::ffff:127.0.0.1", 6]), get }))).toBe("address");
    expect(get).not.toHaveBeenCalled();
  });

  it.each([
    ["another port", "https://app.example:8443/client.json"],
    ["port 80 on https", "https://app.example:80/client.json"],
    ["http", "http://app.example/client.json"],
    ["http on port 443", "http://app.example:443/client.json"],
    ["an IPv4 address as the host", "https://127.0.0.1/client.json"],
    ["a public IPv4 address as the host", "https://8.8.8.8/client.json"],
    ["an IPv6 address as the host", "https://[::1]/client.json"],
    ["an IPv4 address written as a number", "https://2130706433/client.json"],
    ["an IPv4 address written in hex", "https://0x7f.1/client.json"],
    ["localhost", "https://localhost/client.json"],
    ["a trailing dot", "https://app.example./client.json"],
    ["user info", "https://user:pw@app.example/client.json"],
    ["not a URL", "client.json"],
  ])("refuses %s before any lookup", async (_what, href) => {
    const lookup = vi.fn(lookupOf([PUBLIC_V4, 4]));
    const get = vi.fn(ok);
    expect(await refusal(safeFetch(href, { lookup, get }))).toBe("url");
    expect(lookup).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it("takes the default port written out (a URL drops :443 on https)", async () => {
    const get = vi.fn(ok);
    await safeFetch("https://app.example:443/client.json", { lookup: lookupOf([PUBLIC_V4, 4]), get });
    expect(pinnedRequestOptions(get.mock.calls[0]![0], get.mock.calls[0]![1]).port).toBe(443);
  });

  it.each([201, 204, 400, 401, 404, 500])("refuses a %i", async (status) => {
    expect(await refusal(safeFetch("https://app.example/c", { lookup: lookupOf([PUBLIC_V4, 4]), get: async () => ({ status, body: "" }) }))).toBe("status");
  });

  it("passes on the transport's refusal (a redirect, a body too big, a timeout)", async () => {
    for (const rule of ["redirect", "too_big", "timeout", "network"] as const) {
      const get = async () => {
        throw new FetchRefused(rule);
      };
      expect(await refusal(safeFetch("https://app.example/c", { lookup: lookupOf([PUBLIC_V4, 4]), get }))).toBe(rule);
    }
  });
});

describe("pinnedRequestOptions: how the request is pinned", () => {
  const pinned: ResolvedAddress = { address: PUBLIC_V4, family: 4 };
  const options = pinnedRequestOptions(new URL("https://app.example/oauth/client.json"), pinned);

  it("goes to port 443 with the host name for SNI and the certificate, on a socket of its own", () => {
    expect(options).toMatchObject({ host: "app.example", servername: "app.example", port: 443, path: "/oauth/client.json", method: "GET", agent: false });
  });

  it("answers every lookup with the pinned address, in both forms Node asks for", () => {
    const single = vi.fn();
    const all = vi.fn();
    const lookup = options.lookup as unknown as (host: string, options: object, cb: (...args: unknown[]) => void) => void;
    lookup("anything-else.example", {}, single);
    lookup("anything-else.example", { all: true }, all);
    expect(single).toHaveBeenCalledWith(null, PUBLIC_V4, 4);
    expect(all).toHaveBeenCalledWith(null, [{ address: PUBLIC_V4, family: 4 }]);
  });
});

/**
 * The pin against real sockets. A local server stands in for the document's host; the host names end
 * in .example, which never resolves, so a connection can only be made if Node used the pinned address
 * and never asked DNS. Plain http here (no certificate in the repo): the transport is https.request in
 * production, with the same options.
 */
describe("pinnedGet over real sockets", () => {
  const servers: http.Server[] = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
  });

  const LOCAL: ResolvedAddress = { address: "127.0.0.1", family: 4 };

  async function serve(handler: http.RequestListener) {
    const server = http.createServer(handler);
    servers.push(server);
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    const seen: Array<{ url: string; host: string }> = [];
    server.on("request", (request) => seen.push({ url: request.url ?? "", host: request.headers.host ?? "" }));
    // The test's only change to the request: http instead of https, on the test server's port.
    const transport: Parameters<typeof pinnedGet>[2] = (options, onResponse) => http.request({ ...options, port }, onResponse);
    return { transport, seen };
  }

  it("connects to the pinned address for a name that does not resolve, and sends that name as Host", async () => {
    const { transport, seen } = await serve((_request, response) => response.end('{"ok":true}'));
    await expect(pinnedGet(new URL("https://never-resolves.example/oauth/client.json"), LOCAL, transport)).resolves.toEqual({ status: 200, body: '{"ok":true}' });
    expect(seen).toEqual([{ url: "/oauth/client.json", host: expect.stringMatching(/^never-resolves\.example(:\d+)?$/) }]);
  });

  it("net.connect itself uses the pinned lookup, never DNS", async () => {
    const { seen } = await serve((_request, response) => response.end("x"));
    const port = (servers[0]!.address() as AddressInfo).port;
    const socket = net.connect({ host: "never-resolves.example", port, lookup: pinnedLookup(LOCAL) });
    await new Promise<void>((done, fail) => socket.once("connect", done).once("error", fail));
    expect(socket.remoteAddress).toBe("127.0.0.1");
    socket.destroy();
    expect(seen).toEqual([]);
  });

  it("refuses a redirect and never follows it", async () => {
    const { transport, seen } = await serve((request, response) => {
      if (request.url === "/start") response.writeHead(302, { location: "/internal" }).end();
      else response.end("the redirect target");
    });
    expect(await refusal(pinnedGet(new URL("https://app.example/start"), LOCAL, transport))).toBe("redirect");
    expect(seen.map((r) => r.url)).toEqual(["/start"]);
  });

  it.each([301, 303, 307, 308])("refuses a %i too", async (status) => {
    const { transport } = await serve((_request, response) => response.writeHead(status, { location: "https://elsewhere.example/" }).end());
    expect(await refusal(pinnedGet(new URL("https://app.example/c"), LOCAL, transport))).toBe("redirect");
  });

  it("refuses a body over 10 KB by its declared length", async () => {
    const { transport } = await serve((_request, response) => response.end("a".repeat(10 * 1024 + 1)));
    expect(await refusal(pinnedGet(new URL("https://app.example/c"), LOCAL, transport))).toBe("too_big");
  });

  it("refuses a body over 10 KB that declares no length (stops reading there)", async () => {
    const { transport } = await serve((_request, response) => {
      response.writeHead(200, { "transfer-encoding": "chunked" });
      const timer = setInterval(() => response.write("a".repeat(4096)), 5);
      response.on("close", () => clearInterval(timer));
    });
    expect(await refusal(pinnedGet(new URL("https://app.example/c"), LOCAL, transport))).toBe("too_big");
  });

  it("takes a body of exactly 10 KB", async () => {
    const { transport } = await serve((_request, response) => response.end("a".repeat(10 * 1024)));
    const { body } = await pinnedGet(new URL("https://app.example/c"), LOCAL, transport);
    expect(body).toHaveLength(10 * 1024);
  });

  it("gives up at the deadline on a server that never answers", async () => {
    const { transport } = await serve(() => undefined);
    expect(await refusal(pinnedGet(new URL("https://app.example/c"), LOCAL, transport, 80))).toBe("timeout");
  });

  it("gives up at the deadline on a body that never ends", async () => {
    const { transport } = await serve((_request, response) => {
      response.writeHead(200);
      response.write("{");
    });
    expect(await refusal(pinnedGet(new URL("https://app.example/c"), LOCAL, transport, 80))).toBe("timeout");
  });

  it("refuses when the socket is on another address than the one checked", async () => {
    const { transport } = await serve((_request, response) => response.end("x"));
    // The socket really connects to 127.0.0.1 (the pin given to the transport), but the address that was checked is another.
    const elsewhere: Parameters<typeof pinnedGet>[2] = (options, onResponse) => transport({ ...options, lookup: pinnedLookup(LOCAL) }, onResponse);
    expect(await refusal(pinnedGet(new URL("https://app.example/c"), { address: PUBLIC_V4, family: 4 }, elsewhere))).toBe("address");
  });

  it("is a network refusal when nothing listens", async () => {
    const { transport } = await serve((_request, response) => response.end("x"));
    await new Promise((done) => servers.splice(0)[0]!.close(done));
    expect(await refusal(pinnedGet(new URL("https://app.example/c"), LOCAL, transport))).toBe("network");
  });
});
