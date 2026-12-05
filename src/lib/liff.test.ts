// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

const LIFF_ID = "1234567890-AbCdEfGh";
/** A well-formed (fake) Invite token: 32 base64url characters. */
const JOIN_TOKEN = "K7Q2abcdefghijklmnopqrstuvwxyz_-";
const messages = [{ type: "text" as const, text: "hi" }];

const sdk = {
  init: vi.fn(),
  isInClient: vi.fn(),
  isLoggedIn: vi.fn(),
  isApiAvailable: vi.fn(),
  shareTargetPicker: vi.fn(),
  openWindow: vi.fn(),
  login: vi.fn(),
  getAccessToken: vi.fn(),
  getIDToken: vi.fn(),
};
const loaded = vi.fn();

vi.mock("@line/liff", () => {
  loaded();
  return { default: sdk };
});

/** A fresh module each test: the wrapper keeps its one init per page load. */
const load = async () => {
  vi.resetModules();
  return import("./liff");
};

/** How LINE's LIFF transition opens a page: its tokens in the URL fragment. */
const OPENED_BY_LIFF = "/trips/t1/invite#access_token=at&context_token=ct&feature_token=ft";

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", OPENED_BY_LIFF);
  vi.stubEnv("NEXT_PUBLIC_LIFF_ID", LIFF_ID);
  sdk.init.mockResolvedValue(undefined);
  sdk.isInClient.mockReturnValue(true);
  sdk.isLoggedIn.mockReturnValue(true);
  sdk.isApiAvailable.mockReturnValue(true);
  sdk.shareTargetPicker.mockResolvedValue({ status: "success" });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("getLiffIdToken: the one place a LIFF token leaves the SDK (SUC-44, ADR 0005)", () => {
  const TOKEN = "aaa.bbb.ccc";
  beforeEach(() => {
    sdk.getIDToken.mockReturnValue(TOKEN);
  });

  it("hands over the ID token inside LINE's client when LIFF is logged in, never logging in or reading the access token", async () => {
    const liff = await load();
    expect(await liff.getLiffIdToken()).toBe(TOKEN);
    expect(sdk.login).not.toHaveBeenCalled();
    expect(sdk.getAccessToken).not.toHaveBeenCalled();
  });

  it.each([
    ["outside LINE's client", () => sdk.isInClient.mockReturnValue(false)],
    ["not logged in to LIFF", () => sdk.isLoggedIn.mockReturnValue(false)],
    ["with no ID token", () => sdk.getIDToken.mockReturnValue(null)],
    ["when the SDK throws", () => sdk.getIDToken.mockImplementation(() => { throw new Error("x"); })],
    ["when init fails", () => sdk.init.mockRejectedValue(new Error("x"))],
    ["when LIFF may not start in this tab (no LINE tokens, no saved session)", () => window.history.replaceState(null, "", "/sign-in")],
  ])("null %s", async (_case, arrange) => {
    arrange();
    const liff = await load();
    expect(await liff.getLiffIdToken()).toBeNull();
    expect(sdk.login).not.toHaveBeenCalled();
  });
});

/** No path signs in or reads a LINE token (ADR 0002: our server owns sign-in). */
const neverTouchesTokens = () => {
  expect(sdk.login).not.toHaveBeenCalled();
  expect(sdk.getAccessToken).not.toHaveBeenCalled();
  expect(sdk.getIDToken).not.toHaveBeenCalled();
};

describe("LIFF share", () => {
  it.each([
    ["unset", undefined],
    ["blank", ""],
    ["malformed", "../evil"],
    ["placeholder", "YOUR_LIFF_ID"],
  ])("with the LIFF ID %s: unavailable, and the SDK is never loaded", async (_case, id) => {
    vi.stubEnv("NEXT_PUBLIC_LIFF_ID", id);
    const liff = await load();
    expect(await liff.canShareToLine()).toBe(false);
    expect(await liff.shareToLine(messages)).toBe("unavailable");
    expect(loaded).not.toHaveBeenCalled();
    expect(sdk.init).not.toHaveBeenCalled();
  });

  it("inits once with only the LIFF ID, however often it is asked", async () => {
    const liff = await load();
    await liff.canShareToLine();
    await liff.canShareToLine();
    await liff.shareToLine(messages);
    expect(sdk.init).toHaveBeenCalledTimes(1);
    expect(sdk.init).toHaveBeenCalledWith({ liffId: LIFF_ID });
    neverTouchesTokens();
  });

  it("when init throws: unavailable, no throw", async () => {
    sdk.init.mockRejectedValue(new Error("INIT_FAILED"));
    const liff = await load();
    expect(await liff.canShareToLine()).toBe(false);
    expect(await liff.shareToLine(messages)).toBe("unavailable");
    expect(sdk.shareTargetPicker).not.toHaveBeenCalled();
  });

  it("when shareTargetPicker is not available: unavailable, and the picker is never opened", async () => {
    sdk.isApiAvailable.mockImplementation((api: string) => api !== "shareTargetPicker");
    const liff = await load();
    expect(await liff.canShareToLine()).toBe(false);
    expect(await liff.shareToLine(messages)).toBe("unavailable");
    expect(sdk.shareTargetPicker).not.toHaveBeenCalled();
    neverTouchesTokens();
  });

  it("outside LINE and not logged in: unavailable (it never logs in by itself)", async () => {
    sdk.isInClient.mockReturnValue(false);
    sdk.isLoggedIn.mockReturnValue(false);
    const liff = await load();
    expect(await liff.canShareToLine()).toBe(false);
    neverTouchesTokens();
  });

  it("inside LINE but opened by the endpoint URL (not logged in to LIFF): unavailable", async () => {
    sdk.isInClient.mockReturnValue(true);
    sdk.isLoggedIn.mockReturnValue(false);
    const liff = await load();
    expect(await liff.canShareToLine()).toBe(false);
    expect(await liff.shareToLine(messages)).toBe("unavailable");
    expect(sdk.shareTargetPicker).not.toHaveBeenCalled();
  });

  it("outside LINE but already logged in to LIFF: can share", async () => {
    sdk.isInClient.mockReturnValue(false);
    const liff = await load();
    expect(await liff.canShareToLine()).toBe(true);
  });

  it("inside LINE: sends the messages through the picker", async () => {
    const liff = await load();
    expect(await liff.canShareToLine()).toBe(true);
    expect(await liff.shareToLine(messages)).toBe("sent");
    expect(sdk.shareTargetPicker).toHaveBeenCalledWith(messages);
    neverTouchesTokens();
  });

  it("the picker closed without sending: cancelled", async () => {
    sdk.shareTargetPicker.mockResolvedValue(undefined);
    const liff = await load();
    expect(await liff.shareToLine(messages)).toBe("cancelled");
  });

  it("the picker failed: unavailable, no throw", async () => {
    sdk.shareTargetPicker.mockRejectedValue(new Error("EXCEPTION_IN_SUBWINDOW"));
    const liff = await load();
    expect(await liff.shareToLine(messages)).toBe("unavailable");
  });

  describe("never reloads the page (the LIFF browser's login loop)", () => {
    // What the real SDK does in the LIFF browser without LINE's tokens: liff.login(), a full-page hop
    // to LINE's "Logging in" and back, and init never resolves on this page.
    beforeEach(() => {
      sdk.init.mockImplementation(() => {
        const fragment = new URLSearchParams(window.location.hash.slice(1));
        if (sdk.isInClient() && !(fragment.has("access_token") && fragment.has("feature_token"))) {
          sdk.login();
          return new Promise(() => {});
        }
        return Promise.resolve();
      });
    });

    it("inside LINE on a page LINE didn't open with its tokens: no init, no login, the share link instead", async () => {
      for (const url of ["/trips/t1/invite", "/trips/t1/invite#access_token=at", "/trips/t1/invite?liff.hback=2"]) {
        window.history.replaceState(null, "", url);
        const liff = await load();
        expect(await liff.canShareToLine()).toBe(false);
        expect(await liff.shareToLine(messages)).toBe("unavailable");
      }
      expect(sdk.init).not.toHaveBeenCalled();
      expect(sdk.login).not.toHaveBeenCalled();
    });

    it("an init that left the page is never started again in this tab, so it can't loop", async () => {
      // Load 1: init starts and the page goes away before it finishes (here: a login hop anyway).
      sdk.init.mockImplementation(() => {
        sdk.login();
        return new Promise(() => {});
      });
      void (await load()).canShareToLine();
      await vi.waitFor(() => expect(sdk.init).toHaveBeenCalledTimes(1));

      // Load 2, the same tab, even with LINE's tokens: LIFF stays off and the share link is used.
      const again = await load();
      expect(await again.canShareToLine()).toBe(false);
      expect(sdk.init).toHaveBeenCalledTimes(1);
      expect(sdk.login).toHaveBeenCalledTimes(1);
    });

    it("an init that finished leaves nothing behind: the next page load can share", async () => {
      expect(await (await load()).canShareToLine()).toBe(true);
      expect(await (await load()).canShareToLine()).toBe(true);
      expect(sdk.init).toHaveBeenCalledTimes(2);
      expect(sdk.login).not.toHaveBeenCalled();
    });

    it("outside LINE, init never logs in, so it runs without LINE's tokens", async () => {
      sdk.isInClient.mockReturnValue(false);
      window.history.replaceState(null, "", "/trips/t1/invite");
      expect(await (await load()).canShareToLine()).toBe(true);
      expect(sdk.init).toHaveBeenCalledTimes(1);
      expect(sdk.login).not.toHaveBeenCalled();
    });
  });

  describe("the LIFF endpoint, / with liff.state (SUC-42)", () => {
    const enc = encodeURIComponent;
    /** What LINE opens for https://liff.line.me/<id>/trips/t1/invite: the endpoint, its tokens in the fragment. */
    const TOKENS = "#access_token=at&context_token=ct&feature_token=ft";
    const TARGET = "/trips/t1/invite";
    const origin = () => window.location.origin;

    /** The URL the SDK saw when init was called, and where it then went. */
    let sawAtInit: string[];
    let sdkWentTo: string[];
    /** The SDK's own saved session (its tokens in browser storage, which we never read). */
    let sdkHasSession: boolean;

    beforeEach(() => {
      sawAtInit = [];
      sdkWentTo = [];
      sdkHasSession = false;
      // What the real SDK (@liff/init 2.32) does: in the client with neither LINE's tokens nor a saved
      // session it logs in (a hop back to this same URL); otherwise it saves its session, and with
      // liff.state it goes there with location.replace and never resolves; without, it resolves.
      sdk.init.mockImplementation(() => {
        sawAtInit.push(window.location.href);
        const fragment = new URLSearchParams(window.location.hash.slice(1));
        const hasTokens = fragment.has("access_token") && fragment.has("feature_token");
        if (sdk.isInClient() && !hasTokens && !sdkHasSession) {
          sdk.login();
          return new Promise(() => {});
        }
        sdkHasSession = true;
        const [state, ...more] = new URLSearchParams(window.location.search).getAll("liff.state");
        if (state === undefined) return Promise.resolve();
        // Like the SDK, a repeated liff.state is no string, so it isn't followed.
        if (more.length === 0) sdkWentTo.push(new URL(state, origin()).href);
        return new Promise(() => {});
      });
    });

    /** Loads the entry at `/?<search><hash>` and runs it; returns where it sent the page itself. */
    const openEndpoint = async (search: string, hash = TOKENS) => {
      window.history.replaceState(null, "", `/?${search}${hash}`);
      const go = vi.fn<(url: string) => void>();
      const liff = await load();
      void liff.startLiffOnEndpoint(go);
      await vi.waitFor(() => expect(go.mock.calls.length + sawAtInit.length).toBeGreaterThan(0));
      return go;
    };

    /** A later page load in the same tab, at `url`. */
    const openPage = async (url: string) => {
      window.history.replaceState(null, "", url);
      return load();
    };

    it.each([
      ["//evil", "liff.state=//evil.example"],
      ["//evil, encoded", `liff.state=${enc("//evil.example")}`],
      ["/\\evil", "liff.state=/\\evil.example"],
      ["/\\evil, encoded backslash", "liff.state=%2F%5Cevil.example"],
      ["/.//evil", `liff.state=${enc("/.//evil.example")}`],
      ["/a/..//evil", `liff.state=${enc("/a/..//evil.example")}`],
      ["%2F%2Fevil (a path only once decoded again)", `liff.state=${enc("%2F%2Fevil.example")}`],
      ["another site", `liff.state=${enc("https://evil.example/x")}`],
      ["javascript:", `liff.state=${enc("javascript:alert(1)")}`],
      ["nested liff.state on /", `liff.state=${enc(`/?liff.state=${enc("/trips/t1")}`)}`],
      ["nested liff.state on a page", `liff.state=${enc(`/trips/t1?liff.state=${enc("//evil.example")}`)}`],
      ["the root", "liff.state=%2F"],
      ["empty", "liff.state="],
      // SUC-44: an Invite link on the LIFF URL. Only /join/<a well-formed token> is followed.
      ["/join//evil", `liff.state=${enc(`/join//evil.example/${JOIN_TOKEN}`)}`],
      ["/join/..//evil", `liff.state=${enc("/join/..//evil.example")}`],
      ["/join/.//evil", `liff.state=${enc("/join/.//evil.example")}`],
      ["/join/\\evil", `liff.state=${enc("/join/\\evil.example")}`],
      ["/join/ with an encoded backslash", `liff.state=${enc("/join/%5Cevil.example%5Cxxxxxxxxxxxxxxxxxxxx")}`],
      ["/join/%2F%2Fevil", `liff.state=${enc("/join/%2F%2Fevil.example%2Fxxxxxxxxxxxxxxxxx")}`],
      ["/join/<token> with a nested liff.state", `liff.state=${enc(`/join/${JOIN_TOKEN}?liff.state=${enc("//evil.example")}`)}`],
      ["/join/<a short token>", `liff.state=${enc("/join/k7q2")}`],
      ["/join/<token>/more", `liff.state=${enc(`/join/${JOIN_TOKEN}/more`)}`],
    ])("a target it won't follow (%s): to / with no SDK", async (_case, search) => {
      const go = await openEndpoint(search);
      expect(go).toHaveBeenCalledWith("/");
      expect(loaded).not.toHaveBeenCalled();
      expect(sdk.init).not.toHaveBeenCalled();
    });

    it.each([
      ["a double-encoded backslash", `liff.state=${enc("/%5Cevil.example")}`],
      ["a double-encoded //", `liff.state=${enc("/%2F%2Fevil.example")}`],
      ["two liff.state, the second off-site", `liff.state=${enc(TARGET)}&liff.state=${enc("//evil.example")}`],
      ["a dot segment", `liff.state=${enc("/trips/x/../t1/invite")}`],
    ])("whatever it does follow stays on this site (%s)", async (_case, search) => {
      const go = await openEndpoint(search);
      await vi.waitFor(() => expect(sdkWentTo.length + go.mock.calls.length).toBeGreaterThan(0));
      for (const url of [...sdkWentTo, ...go.mock.calls.map(([to]) => new URL(to, origin()).href)]) {
        expect(new URL(url).origin).toBe(origin());
        expect(new URL(url).pathname.startsWith("//")).toBe(false);
      }
    });

    it("before init, the address is exactly /?liff.state=<the target we checked>, so the SDK follows only that", async () => {
      await openEndpoint(`liff.state=${enc(TARGET)}&liff.state=${enc("//evil.example")}&x=1`);
      await vi.waitFor(() => expect(sdk.init).toHaveBeenCalledTimes(1));
      // LINE's tokens stay in the fragment: without them, the SDK in LINE would log in instead.
      expect(sawAtInit).toEqual([`${origin()}/?liff.state=${enc(TARGET)}${TOKENS}`]);
      expect(sdk.init).toHaveBeenCalledWith({ liffId: LIFF_ID });
      expect(sdkWentTo).toEqual([`${origin()}${TARGET}`]);
      neverTouchesTokens();
    });

    it("an Invite link on the LIFF URL (SUC-44): before init, the address is exactly /?liff.state=<encoded /join/<token>>", async () => {
      const join = `/join/${JOIN_TOKEN}`;
      await openEndpoint(`liff.state=${enc(join)}&liff.state=${enc("//evil.example")}`);
      await vi.waitFor(() => expect(sdk.init).toHaveBeenCalledTimes(1));
      expect(sawAtInit).toEqual([`${origin()}/?liff.state=${enc(join)}${TOKENS}`]);
      expect(sdkWentTo).toEqual([`${origin()}${join}`]);
      // The token never sits in our tab flag, only the hash of the target.
      expect(window.sessionStorage.getItem("tp:liff-init-pending")).toBe(sha256(join));
      neverTouchesTokens();
    });

    it("the SDK lands on the target with its session saved: that page, a reload and the next page can share", async () => {
      const go = await openEndpoint(`liff.state=${enc(TARGET)}`);
      await vi.waitFor(() => expect(sdkWentTo).toHaveLength(1));
      expect(go).not.toHaveBeenCalled();

      expect(await (await openPage(TARGET)).canShareToLine()).toBe(true);
      expect(await (await openPage(TARGET)).canShareToLine()).toBe(true);
      expect(await (await openPage("/trips/t1/settlement")).canShareToLine()).toBe(true);
      expect(sdk.init).toHaveBeenCalledTimes(4);
      expect(window.sessionStorage.getItem("tp:liff-session")).not.toBeNull();
      expect(sdk.login).not.toHaveBeenCalled();
      neverTouchesTokens();
    });

    it("an init that left the page another way (a login hop) never counts as the SDK's landing", async () => {
      // LINE's tokens are there but no good (expired, say): the SDK logs in, a hop that comes back to
      // the endpoint URL it was on.
      sdk.init.mockImplementation(() => {
        sawAtInit.push(window.location.href);
        sdk.login();
        return new Promise(() => {});
      });
      await openEndpoint(`liff.state=${enc(TARGET)}`);
      await vi.waitFor(() => expect(sdk.login).toHaveBeenCalledTimes(1));

      // Back on the endpoint: the pending flag is set, so a plain hop to the target, no SDK.
      const go = vi.fn<(url: string) => void>();
      window.history.replaceState(null, "", `/?liff.state=${enc(TARGET)}&liff.hback=2${TOKENS}`);
      await (await load()).startLiffOnEndpoint(go);
      expect(go).toHaveBeenCalledWith(TARGET);
      expect(sdk.init).toHaveBeenCalledTimes(1);

      // On the target, and every page after: LIFF stays off, so at most one login hop, ever.
      expect(await (await openPage(TARGET)).canShareToLine()).toBe(false);
      expect(await (await openPage("/trips/t1/settlement")).canShareToLine()).toBe(false);
      expect(sdk.init).toHaveBeenCalledTimes(1);
      expect(sdk.login).toHaveBeenCalledTimes(1);
    });

    it("runs once per page load however often it is started (React runs effects twice in development)", async () => {
      window.history.replaceState(null, "", `/?liff.state=${enc(TARGET)}${TOKENS}`);
      const go = vi.fn<(url: string) => void>();
      const liff = await load();
      void liff.startLiffOnEndpoint(go);
      await vi.waitFor(() => expect(sdk.init).toHaveBeenCalledTimes(1));
      void liff.startLiffOnEndpoint(go);
      await vi.waitFor(() => expect(sdkWentTo).toHaveLength(1));
      expect(go).not.toHaveBeenCalled();
      expect(sdk.init).toHaveBeenCalledTimes(1);
    });

    it("opened without LINE's tokens: no init (it would log in), on to the target", async () => {
      const go = await openEndpoint(`liff.state=${enc(TARGET)}`, "");
      await vi.waitFor(() => expect(go).toHaveBeenCalledWith(TARGET));
      expect(sdk.init).not.toHaveBeenCalled();
      expect(sdk.login).not.toHaveBeenCalled();
    });

    it("with the pending flag already set: a plain location.replace to the target, and the SDK never loads", async () => {
      window.sessionStorage.setItem("tp:liff-init-pending", "1");
      const go = await openEndpoint(`liff.state=${enc(TARGET)}`);
      expect(go).toHaveBeenCalledWith(TARGET);
      expect(loaded).not.toHaveBeenCalled();
      expect(sdk.init).not.toHaveBeenCalled();
      expect(await (await openPage(TARGET)).canShareToLine()).toBe(false);
    });

    it("the pending flag never holds the target (an Invite link carries its token there): only its SHA-256", async () => {
      // A well-formed token: only /join/<32 base64url characters> is followed (SUC-44).
      const invite = "/join/K7Q2secretabcdefghijklmnopqrstuv";
      const flagAtInit: (string | null)[] = [];
      sdk.init.mockImplementation(() => {
        sawAtInit.push(window.location.href);
        flagAtInit.push(window.sessionStorage.getItem("tp:liff-init-pending"));
        return new Promise(() => {});
      });
      await openEndpoint(`liff.state=${enc(invite)}`);
      await vi.waitFor(() => expect(flagAtInit).toHaveLength(1));
      expect(flagAtInit).toEqual([sha256(invite)]);
      expect(flagAtInit[0]).not.toContain("K7Q2secret");

      // The SDK's own redirect still counts as its landing (there, init finishes with its saved session).
      sdk.init.mockResolvedValue(undefined);
      expect(await (await openPage(invite)).canShareToLine()).toBe(true);
      expect(window.sessionStorage.getItem("tp:liff-init-pending")).toBeNull();
    });

    it("a pending flag naming the target from an earlier endpoint init is not trusted on a second endpoint visit", async () => {
      window.sessionStorage.setItem("tp:liff-init-pending", sha256(TARGET));
      const go = await openEndpoint(`liff.state=${enc(TARGET)}`);
      expect(go).toHaveBeenCalledWith(TARGET);
      expect(await (await openPage(TARGET)).canShareToLine()).toBe(false);
      expect(sdk.init).not.toHaveBeenCalled();
    });

    it("when init fails on the endpoint: on to the target anyway, and no session flag", async () => {
      sdk.init.mockRejectedValue(new Error("INIT_FAILED"));
      const go = await openEndpoint(`liff.state=${enc(TARGET)}`);
      await vi.waitFor(() => expect(go).toHaveBeenCalledWith(TARGET));
      expect(window.sessionStorage.getItem("tp:liff-session")).toBeNull();
      expect(window.sessionStorage.getItem("tp:liff-init-pending")).toBeNull();
    });

    it("without a LIFF ID (the proxy wouldn't serve the entry): on to the target, no SDK", async () => {
      vi.stubEnv("NEXT_PUBLIC_LIFF_ID", "");
      const go = await openEndpoint(`liff.state=${enc(TARGET)}`);
      await vi.waitFor(() => expect(go).toHaveBeenCalledWith(TARGET));
      expect(loaded).not.toHaveBeenCalled();
    });
  });

  describe("the session flag (SUC-42)", () => {
    beforeEach(() => {
      sdk.isInClient.mockReturnValue(true);
      window.history.replaceState(null, "", "/trips/t1/settlement");
    });

    it("inside LINE without LINE's tokens, the flag lets init run: the SDK reuses its saved session", async () => {
      window.sessionStorage.setItem("tp:liff-session", "1");
      expect(await (await load()).canShareToLine()).toBe(true);
      expect(sdk.init).toHaveBeenCalledTimes(1);
      neverTouchesTokens();
    });

    it("a successful init sets the flag", async () => {
      window.history.replaceState(null, "", OPENED_BY_LIFF);
      await (await load()).canShareToLine();
      expect(window.sessionStorage.getItem("tp:liff-session")).not.toBeNull();
    });

    it("a failed init doesn't", async () => {
      window.history.replaceState(null, "", OPENED_BY_LIFF);
      sdk.init.mockRejectedValue(new Error("INIT_FAILED"));
      await (await load()).canShareToLine();
      expect(window.sessionStorage.getItem("tp:liff-session")).toBeNull();
    });

    it("the pending flag still wins over it: no init", async () => {
      window.sessionStorage.setItem("tp:liff-session", "1");
      window.sessionStorage.setItem("tp:liff-init-pending", "1");
      expect(await (await load()).canShareToLine()).toBe(false);
      expect(sdk.init).not.toHaveBeenCalled();
    });
  });

  it("a check that throws counts as unavailable", async () => {
    sdk.isApiAvailable.mockImplementation(() => {
      throw new Error("boom");
    });
    const liff = await load();
    expect(await liff.canShareToLine()).toBe(false);
  });
});

describe("openInPhoneBrowser: out of LINE's browser, which saves no file (SUC-81)", () => {
  const urlToOpen = () => `${window.location.origin}/account?openExternalBrowser=1`;

  it("with LIFF running: LIFF opens the page in the phone's own browser, and this page stays", async () => {
    const go = vi.fn();
    await (await load()).openInPhoneBrowser(urlToOpen(), go);
    expect(sdk.openWindow).toHaveBeenCalledWith({ url: urlToOpen(), external: true });
    expect(go).not.toHaveBeenCalled();
    neverTouchesTokens();
  });

  it.each([
    ["another site", "https://evil.example/account?openExternalBrowser=1"],
    ["this host on another scheme", () => `${window.location.origin.replace(/^https?/, "ftp")}/account`],
    ["this host on another port", () => `${window.location.protocol}//${window.location.hostname}:8443/account`],
    ["a look-alike host", () => `${window.location.origin}.evil.example/account`],
    ["a protocol-relative address", "//evil.example/account"],
    ["a relative address", "/account?openExternalBrowser=1"],
    ["a javascript: address", "javascript:alert(1)"],
    ["nothing", ""],
  ])("refuses %s: opens nothing, and LIFF is never started for it", async (_case, url) => {
    const go = vi.fn();
    await (await load()).openInPhoneBrowser(typeof url === "function" ? url() : url, go);
    expect(sdk.openWindow).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
    expect(sdk.init).not.toHaveBeenCalled();
  });

  it.each([
    ["LIFF may not start in this tab (opened by the normal URL)", () => window.history.replaceState(null, "", "/account")],
    ["there is no LIFF ID", () => vi.stubEnv("NEXT_PUBLIC_LIFF_ID", "")],
    ["init fails", () => sdk.init.mockRejectedValue(new Error("x"))],
    ["LIFF's own way out throws", () => sdk.openWindow.mockImplementation(() => { throw new Error("x"); })],
  ])("when %s: a plain visit to the link, which LINE reads the mark on", async (_case, arrange) => {
    arrange();
    const go = vi.fn();
    await (await load()).openInPhoneBrowser(urlToOpen(), go);
    expect(go).toHaveBeenCalledWith(urlToOpen());
    expect(sdk.login).not.toHaveBeenCalled();
  });
});
