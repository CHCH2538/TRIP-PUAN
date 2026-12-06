import { describe, expect, it } from "vitest";
import { backHrefOf, doneHrefOf, fromTripOf, screenHrefOf, toastOf } from "./hrefs";

describe("my PromptPay links (SUC-38)", () => {
  it("goes back to the Trip's Members screen only for a well-formed Trip ID", () => {
    expect(backHrefOf(fromTripOf("t1"))).toBe("/trips/t1/members");
    for (const bad of [undefined, "", "//evil.example", "../x", "a/b", ["t1"]]) expect(backHrefOf(fromTripOf(bad))).toBe("/");
  });

  it("lands with the toast on the screen it came from", () => {
    expect(doneHrefOf("t1", "saved")).toBe("/trips/t1/members?promptPay=saved");
    expect(doneHrefOf(undefined, "removed")).toBe("/account/promptpay?promptPay=removed");
  });

  it("a replace that waits (ADR 0008) always lands on this screen, keeping the Trip to go back to", () => {
    expect(doneHrefOf(undefined, "waiting")).toBe("/account/promptpay?promptPay=waiting");
    expect(doneHrefOf("t1", "waiting")).toBe("/account/promptpay?from=t1&promptPay=waiting");
    // Not one of the Members screen's toasts.
    expect(toastOf("waiting")).toBeNull();
  });

  it("links back to this screen, keeping only a checked Trip ID, asking for a fresh sign-in when told (SUC-48)", () => {
    expect(screenHrefOf(undefined)).toBe("/account/promptpay");
    expect(screenHrefOf("t1")).toBe("/account/promptpay?from=t1");
    expect(screenHrefOf("t1", { reauth: true })).toBe("/account/promptpay?from=t1&reauth=1");
    expect(screenHrefOf(undefined, { reauth: true })).toBe("/account/promptpay?reauth=1");
  });

  it("reads only the three toasts", () => {
    expect(toastOf("changed")).toBe("changed");
    expect(toastOf("other")).toBeNull();
    expect(toastOf(undefined)).toBeNull();
  });
});
