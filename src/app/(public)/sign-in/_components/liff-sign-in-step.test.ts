// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runLiffSignIn, type LiffSignInStepDeps } from "./liff-sign-in-step";

// The browser defaults are replaced by `deps` in every test; the server action stays on the server.
vi.mock("../actions", () => ({ signInWithLiff: vi.fn() }));
vi.mock("@/lib/liff", () => ({ getLiffIdToken: vi.fn() }));

const START = "/auth/line/start?returnTo=%2Fjoin%2Fk7q2";
const RETURN_TO = "/join/k7q2";
const TOKEN = "aaa.bbb.ccc";

let go: ReturnType<typeof vi.fn<(url: string) => void>>;
let deps: LiffSignInStepDeps;

beforeEach(() => {
  vi.useFakeTimers();
  window.sessionStorage.clear();
  go = vi.fn<(url: string) => void>();
  deps = { go, getIdToken: vi.fn(async () => TOKEN), signIn: vi.fn(async () => ({ ok: true as const, returnTo: RETURN_TO })) };
});
afterEach(() => vi.useRealTimers());

const run = () => runLiffSignIn(START, RETURN_TO, deps);

describe("the sign-in page's LIFF step (SUC-44, ADR 0005)", () => {
  it("posts the ID token once and goes where the server says", async () => {
    await run();
    expect(deps.signIn).toHaveBeenCalledWith(TOKEN, RETURN_TO);
    expect(go.mock.calls).toEqual([[RETURN_TO]]);
  });

  it.each<[string, () => void]>([
    ["no ID token", () => (deps.getIdToken = vi.fn(async () => null))],
    ["the SDK throws", () => (deps.getIdToken = vi.fn(async () => Promise.reject(new Error("x"))))],
    ["the server refuses", () => (deps.signIn = vi.fn(async () => ({ ok: false as const })))],
    ["a network error", () => (deps.signIn = vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))))],
  ])("falls back to the redirect sign-in when %s", async (_case, arrange) => {
    arrange();
    await run();
    expect(go.mock.calls).toEqual([[START]]);
  });

  it("never posts without a token", async () => {
    deps.getIdToken = vi.fn(async () => null);
    await run();
    expect(deps.signIn).not.toHaveBeenCalled();
  });

  it("gives the whole step 5 seconds, then falls back, and never goes twice", async () => {
    let answer: (value: { ok: true; returnTo: string }) => void = () => {};
    deps.signIn = vi.fn(() => new Promise<{ ok: true; returnTo: string }>((resolve) => (answer = resolve)));
    const step = run();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(go).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(go.mock.calls).toEqual([[START]]);
    answer({ ok: true, returnTo: RETURN_TO });
    await step;
    expect(go.mock.calls).toEqual([[START]]);
  });

  it("marks the tab before the POST, so a second visit goes straight to the redirect sign-in (no loop)", async () => {
    deps.signIn = vi.fn(async () => {
      expect(window.sessionStorage.getItem("tp:liff-sign-in-tried")).toBe("1");
      return { ok: true as const, returnTo: RETURN_TO };
    });
    await run();
    go.mockClear();
    vi.mocked(deps.getIdToken).mockClear();
    await run();
    expect(deps.getIdToken).not.toHaveBeenCalled();
    expect(go.mock.calls).toEqual([[START]]);
  });
});
