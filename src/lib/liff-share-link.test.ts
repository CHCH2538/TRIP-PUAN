// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPendingShare, liffShareUrl, pendingSharePosition } from "./liff-share-link";
import { liffStateTarget } from "./liff-state";

const LIFF_ID = "1234567890-AbCdEfGh";
const LINE_UA = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Line/14.20.0";
const SAFARI_UA = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.0 Safari/604.1";
const PAGE = "/trips/t1/collections/c1?recorded=m1";
const browser = (userAgent: string) => vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(userAgent);

beforeEach(() => {
  window.history.replaceState(null, "", `${PAGE}#top`);
  vi.stubEnv("NEXT_PUBLIC_LIFF_ID", LIFF_ID);
  browser(LINE_UA);
});
afterEach(() => vi.unstubAllEnvs());

describe("sharing from a page opened inside LINE by its normal URL (SUC-80)", () => {
  it("the same page through liff.line.me, marked with which share button was pressed", () => {
    expect(liffShareUrl(1)).toBe(`https://liff.line.me/${LIFF_ID}${PAGE}&share=1`);
    window.history.replaceState(null, "", "/trips/t1/settlement");
    expect(liffShareUrl(0)).toBe(`https://liff.line.me/${LIFF_ID}/trips/t1/settlement?share=0`);
  });

  it("the LIFF endpoint follows that link back to the page", () => {
    expect(liffStateTarget(new URLSearchParams({ "liff.state": `${PAGE}&share=1` }))).toBe(`${PAGE}&share=1`);
  });

  it.each([
    ["outside LINE", () => browser(SAFARI_UA)],
    ["without a LIFF ID", () => vi.stubEnv("NEXT_PUBLIC_LIFF_ID", "")],
    ["with a malformed LIFF ID", () => vi.stubEnv("NEXT_PUBLIC_LIFF_ID", "not-a-liff-id")],
    ["on a page already reopened to share (one hop only)", () => window.history.replaceState(null, "", `${PAGE}&share=0`)],
  ])("no such link %s", (_case, arrange) => {
    arrange();
    expect(liffShareUrl(0)).toBeNull();
  });

  it("the reopened page knows which button asked; anything but a small number is no mark", () => {
    expect(pendingSharePosition()).toBeNull();
    window.history.replaceState(null, "", `${PAGE}&share=1`);
    expect(pendingSharePosition()).toBe(1);
    for (const value of ["", "-1", "1.5", "abc", "123", "1%20"]) {
      window.history.replaceState(null, "", `${PAGE}&share=${value}`);
      expect(pendingSharePosition()).toBeNull();
    }
  });

  it("clearing the mark leaves the rest of the address and reloads nothing", () => {
    window.history.replaceState({ kept: true }, "", `${PAGE}&share=1#top`);
    clearPendingShare();
    expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe(`${PAGE}#top`);
    expect(window.history.state).toEqual({ kept: true });
    expect(pendingSharePosition()).toBeNull();
  });
});
