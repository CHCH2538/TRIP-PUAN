// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDraft, DRAFT_MAX_AGE_MS, draftKey, hasDraftForPage, isDeniedField, saveDraft, takeDraft } from "./skew-draft";

const ALLOW = ["title", "amount", "member"] as const;

beforeEach(() => {
  window.sessionStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T05:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const stored = (formKey = "expense") => JSON.parse(window.sessionStorage.getItem(draftKey(formKey))!);

describe("skew draft: save and restore once (SUC-78)", () => {
  it("keys the draft by form and page, and keeps the time and the values", () => {
    saveDraft("expense", ALLOW, { title: "ข้าวเช้า", amount: "120", member: ["m1", "m2"] });
    expect(window.sessionStorage.getItem(`tp-draft:expense:${window.location.pathname}`)).not.toBeNull();
    expect(stored()).toEqual({ savedAt: Date.now(), values: { title: "ข้าวเช้า", amount: "120", member: ["m1", "m2"] } });
  });

  it("hands the values back once, then drops the draft", () => {
    saveDraft("expense", ALLOW, { title: "ข้าวเช้า", amount: "120" });
    expect(takeDraft("expense", ALLOW)).toEqual({ title: "ข้าวเช้า", amount: "120" });
    expect(takeDraft("expense", ALLOW)).toBeNull();
    expect(window.sessionStorage.getItem(draftKey("expense"))).toBeNull();
  });

  it("clearDraft removes it (the action answered)", () => {
    saveDraft("expense", ALLOW, { title: "x" });
    clearDraft("expense");
    expect(takeDraft("expense", ALLOW)).toBeNull();
  });

  it("another form's, or another page's, draft is not restored", () => {
    saveDraft("expense", ALLOW, { title: "x" });
    expect(takeDraft("side-expense", ALLOW)).toBeNull();
    window.sessionStorage.setItem("tp-draft:expense:/somewhere-else", window.sessionStorage.getItem(draftKey("expense"))!);
    window.sessionStorage.removeItem(draftKey("expense"));
    expect(takeDraft("expense", ALLOW)).toBeNull();
  });
});

describe("skew draft: expiry", () => {
  it("a draft just under 10 minutes old is restored", () => {
    saveDraft("expense", ALLOW, { title: "x" });
    vi.setSystemTime(Date.now() + DRAFT_MAX_AGE_MS - 1);
    expect(takeDraft("expense", ALLOW)).toEqual({ title: "x" });
  });

  it("a draft 10 minutes old is dropped, and so is every other old draft", () => {
    saveDraft("expense", ALLOW, { title: "x" });
    window.sessionStorage.setItem("tp-draft:old-form:/elsewhere", JSON.stringify({ savedAt: Date.now() - 1, values: { title: "y" } }));
    vi.setSystemTime(Date.now() + DRAFT_MAX_AGE_MS);
    expect(takeDraft("expense", ALLOW)).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
  });

  it("a broken draft is dropped without a throw", () => {
    window.sessionStorage.setItem(draftKey("expense"), "{not json");
    expect(takeDraft("expense", ALLOW)).toBeNull();
    expect(window.sessionStorage.getItem(draftKey("expense"))).toBeNull();
  });
});

describe("skew draft: privacy", () => {
  it("writes only the allow-listed names", () => {
    saveDraft("expense", ALLOW, { title: "x", amount: "1", other: "not on the list" });
    expect(stored().values).toEqual({ title: "x", amount: "1" });
  });

  it.each([
    "promptPayId",
    "promptpay",
    "receivingAccount",
    "accountNumber",
    "bankAccount",
    "phone",
    "phoneNumber",
    "token",
    "slipImage",
    "receiptFile",
    "photo",
    "password",
  ])("never writes %s, even when the caller allow-lists it", (name) => {
    expect(isDeniedField(name)).toBe(true);
    saveDraft("expense", [...ALLOW, name], { title: "x", [name]: "0812345678" });
    expect(stored().values).toEqual({ title: "x" });
    expect(window.sessionStorage.getItem(draftKey("expense"))).not.toContain("0812345678");
  });

  it("allows the names the forms use", () => {
    for (const name of ["name", "destination", "startDate", "endDate", "title", "amount", "spentOn", "categoryId", "note", "chargedTo", "member", "dueDate"]) {
      expect(isDeniedField(name), name).toBe(false);
    }
  });

  it("never restores a denied name that someone planted in storage", () => {
    window.sessionStorage.setItem(
      draftKey("expense"),
      JSON.stringify({ savedAt: Date.now(), values: { title: "x", promptPayId: "0812345678", other: "y" } }),
    );
    expect(takeDraft("expense", [...ALLOW, "promptPayId"])).toEqual({ title: "x" });
  });

  it("never writes a File or an object, only text and lists of text", () => {
    saveDraft("expense", ALLOW, { title: new File(["x"], "a.png"), amount: { n: 1 }, member: ["m1", 2] });
    expect(window.sessionStorage.getItem(draftKey("expense"))).toBeNull();
  });

  it("writes nothing when no allowed field has a value", () => {
    saveDraft("expense", ALLOW, { other: "x" });
    expect(window.sessionStorage.length).toBe(0);
  });

  it("does not touch localStorage", () => {
    saveDraft("expense", ALLOW, { title: "x" });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(1);
  });
});

describe("skew draft: storage that fails never throws", () => {
  it("full: setItem throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => saveDraft("expense", ALLOW, { title: "x" })).not.toThrow();
  });

  it("blocked: reaching sessionStorage throws (LINE's in-app browser)", () => {
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(() => saveDraft("expense", ALLOW, { title: "x" })).not.toThrow();
    expect(takeDraft("expense", ALLOW)).toBeNull();
    expect(() => clearDraft("expense")).not.toThrow();
  });

  it("getItem and removeItem throw", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("no");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("no");
    });
    expect(takeDraft("expense", ALLOW)).toBeNull();
    expect(() => clearDraft("expense")).not.toThrow();
  });
});

describe("skew draft: the error screen's check (SUC-78)", () => {
  it("is true only for a fresh draft on this page", () => {
    expect(hasDraftForPage()).toBe(false);
    window.sessionStorage.setItem("tp-draft:x:/other", JSON.stringify({ savedAt: Date.now(), values: { a: "1" } }));
    expect(hasDraftForPage()).toBe(false);
    window.sessionStorage.setItem(`tp-draft:x:${window.location.pathname}`, JSON.stringify({ savedAt: Date.now() - DRAFT_MAX_AGE_MS, values: { a: "1" } }));
    expect(hasDraftForPage()).toBe(false);
    window.sessionStorage.setItem(`tp-draft:y:${window.location.pathname}`, JSON.stringify({ savedAt: Date.now(), values: { a: "1" } }));
    expect(hasDraftForPage()).toBe(true);
  });

  it("is false, without a throw, when storage is blocked or a draft is broken", () => {
    window.sessionStorage.setItem(`tp-draft:x:${window.location.pathname}`, "not json");
    expect(hasDraftForPage()).toBe(false);
    const spy = vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(hasDraftForPage()).toBe(false);
    spy.mockRestore();
  });
});
