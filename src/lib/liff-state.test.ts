import { describe, expect, it } from "vitest";
import { liffStateTarget } from "./liff-state";

const target = (state: string | null) =>
  liffStateTarget(new URLSearchParams(state === null ? "" : `liff.state=${encodeURIComponent(state)}`));

describe("liffStateTarget", () => {
  it("follows a path on this site, keeping its query", () => {
    expect(target("/trips/abc")).toBe("/trips/abc");
    // The join message's buttons (SUC-47): one hop each.
    expect(target("/trips/new")).toBe("/trips/new");
    expect(target("/link-trip")).toBe("/link-trip");
    expect(target("/trips/abc/collections/c1?member=m1")).toBe("/trips/abc/collections/c1?member=m1");
  });

  it("ignores a missing, empty or root state", () => {
    expect(target(null)).toBeNull();
    expect(target("")).toBeNull();
    expect(target("/")).toBeNull();
  });

  it("never leaves the site", () => {
    for (const state of ["https://evil.example/x", "//evil.example/x", "/\\evil.example", "\\\\evil.example", "evil.example", "javascript:alert(1)"]) {
      expect(target(state)).toBeNull();
    }
  });

  it("never leaves the site once dot segments are folded", () => {
    for (const state of ["/.//evil.com", "/..//evil.com", "/%2e//evil.com", "/a/..//evil.com", "/%2e%2e//evil.com", "/a/b/../..//evil.com/x?y=1"]) {
      expect(target(state)).toBeNull();
    }
    expect(target("/trips/a/../b")).toBe("/trips/b");
  });

  it("is one hop: a target carrying its own liff.state is not followed, so the proxy can't redirect in a loop", () => {
    expect(target(`/?liff.state=${encodeURIComponent("/trips/abc")}`)).toBeNull();
    expect(target(`/trips/abc?liff.state=${encodeURIComponent("/trips/abc")}`)).toBeNull();
    expect(target("/trips/abc?liff.hback=2")).toBe("/trips/abc?liff.hback=2");
  });

  describe("an Invite link on the LIFF URL (SUC-44): /join/<token> only, with a well-formed token", () => {
    const TOKEN = "K7Q2abcdefghijklmnopqrstuvwxyz_-";

    it("follows /join/<token>", () => {
      expect(target(`/join/${TOKEN}`)).toBe(`/join/${TOKEN}`);
    });

    it("follows nothing else under /join", () => {
      for (const state of [
        "/join",
        "/join/",
        "/join/k7q2",
        `/join/${TOKEN}x`,
        `/join/${TOKEN}/`,
        `/join/${TOKEN}/more`,
        `/join/${TOKEN.slice(1)}=`,
        "/join/%2F%2Fevil.example%2Fxxxxxxxxxxxxxxxxxx",
        "/join/%5Cevil.example%5Cxxxxxxxxxxxxxxxxxxxxx",
        `/join/${TOKEN}?liff.state=${encodeURIComponent("//evil.example")}`,
        `/join/x/..//evil.example`,
      ]) {
        expect(target(state), state).toBeNull();
      }
    });

    it("a dot segment that lands on /join/<token> is followed only as that canonical path", () => {
      expect(target(`/trips/../join/${TOKEN}`)).toBe(`/join/${TOKEN}`);
      expect(target(`/join/x/../${TOKEN}`)).toBe(`/join/${TOKEN}`);
    });
  });
});
