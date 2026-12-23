import { describe, expect, it } from "vitest";
import { getStrings } from "@/strings";
import { checkStep, errorsFromIssues, moneySent, newCollectionDraft, type CollectionDraft, type CreateTripDraft } from "./create-trip-steps";
import { fieldErrorText } from "./field-error-text";

const draft: CreateTripDraft = {
  details: { name: "โตเกียว 5 วัน", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
  look: { code: "HND", typed: false, theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
  holder: "me",
  account: "separate",
  promptPay: { kind: "typed", text: "081-234-5678" },
  collections: [],
  moneyMode: "pool",
  budget: { type: "none", amount: "" },
};

/** The money step of a pool Trip, which the SUC-113 fields leave as it was. */
const pool = { moneyMode: "pool" as const, budget: { type: "none" as const, amount: "" } };

describe("checkStep", () => {
  it("passes a complete draft on every step", () => {
    expect(checkStep("details", draft)).toEqual({});
    expect(checkStep("look", draft)).toEqual({});
    expect(checkStep("money", draft)).toEqual({});
  });

  it("details: name, destination and both dates are required, and the trip can't end before it starts", () => {
    const empty = { ...draft, details: { name: "  ", destination: "", startDate: "", endDate: "" } };
    // The dates are one field (SUC-88): one error, whichever of the two is missing.
    expect(checkStep("details", empty)).toEqual({ name: "required", destination: "required", dates: "required" });
    expect(checkStep("details", { ...draft, details: { ...draft.details, endDate: "" } })).toEqual({ dates: "required" });
    const backwards = { ...draft, details: { ...draft.details, endDate: "2027-04-02" } };
    expect(checkStep("details", backwards)).toEqual({ dates: "beforeStart" });
    const sameDay = { ...draft, details: { ...draft.details, endDate: "2027-04-03" } };
    expect(checkStep("details", sameDay)).toEqual({});
  });

  it("look: the code must be exactly 3 letters", () => {
    expect(checkStep("look", { ...draft, look: { ...draft.look, code: "HN" } })).toEqual({ code: "invalid" });
    expect(checkStep("look", { ...draft, look: { ...draft.look, code: "" } })).toEqual({ code: "invalid" });
  });

  it("money: a PromptPay ID is required and must be a mobile number or a valid national ID", () => {
    const typed = (text: string) => ({ ...draft, promptPay: { kind: "typed" as const, text } });
    expect(checkStep("money", typed(" "))).toEqual({ promptPayId: "required" });
    expect(checkStep("money", typed("12345"))).toEqual({ promptPayId: "invalid" });
    expect(checkStep("money", typed("1-1017-00230-70-8"))).toEqual({});
  });

  it("money: a QR read and confirmed on the device passes; the server reads it again", () => {
    const promptPay = { kind: "qr" as const, payload: "example", id: { kind: "phone" as const, value: "0812345678" }, hadAmount: false };
    expect(checkStep("money", { ...draft, promptPay })).toEqual({});
  });

  it("money (SUC-86): 'use my Personal account' needs no PromptPay ID; planned collections are still checked", () => {
    const personal = { ...draft, account: "personal" as const, promptPay: { kind: "typed" as const, text: "" } };
    expect(checkStep("money", personal)).toEqual({});
    expect(checkStep("money", { ...personal, collections: [{ key: 1, amount: "", dueDate: "2027-01-15", repeat: "once" as const, untilDate: "", target: "" }] })).toEqual({ "collections.0.amount": "required" });
  });

  it("money (SUC-86): 'someone else' has nothing to check, whatever was typed before the choice", () => {
    const later = { ...draft, holder: "later" as const, promptPay: { kind: "typed" as const, text: "12345" }, collections: [{ key: 1, amount: "", dueDate: "", repeat: "once" as const, untilDate: "", target: "" }] };
    expect(checkStep("money", later)).toEqual({});
    expect(checkStep("money", { ...later, account: "personal" })).toEqual({});
  });

  it("money: each planned collection needs an amount above ฿0 and a due date", () => {
    const collections = [
      { key: 1, amount: "10,000", dueDate: "2027-01-15", repeat: "once" as const, untilDate: "", target: "" },
      { key: 2, amount: "", dueDate: "", repeat: "once" as const, untilDate: "", target: "" },
      { key: 3, amount: "ten", dueDate: "2027-03-01", repeat: "once" as const, untilDate: "", target: "" },
      { key: 4, amount: "0", dueDate: "2027-03-01", repeat: "once" as const, untilDate: "", target: "" },
    ];
    expect(checkStep("money", { ...draft, collections })).toEqual({
      "collections.1.amount": "required",
      "collections.1.dueDate": "required",
      "collections.2.amount": "invalid",
      "collections.3.amount": "too_small",
    });
  });
});

describe("moneySent (SUC-86): what the money step sends", () => {
  const collections = [{ key: 7, amount: "500", dueDate: "2027-01-15", repeat: "once" as const, untilDate: "", target: "" }];
  const typed = { kind: "typed" as const, text: "0812345678" };
  const qr = { kind: "qr" as const, payload: "example-qr-text", id: { kind: "phone" as const, value: "0812345678" }, hadAmount: false };

  it("'use my Personal account' sends the choice and never a number, even one typed before the choice", () => {
    const sent = moneySent({ ...pool, holder: "me", account: "personal", promptPay: typed, collections });
    expect(sent).toEqual({ tripAccount: "personal", collections: [{ amount: "500", dueDate: "2027-01-15" }] });
    expect(JSON.stringify(sent)).not.toContain("0812345678");
    expect(JSON.stringify(moneySent({ ...pool, holder: "me", account: "personal", promptPay: qr, collections }))).not.toMatch(/example-qr-text|0812345678/);
  });

  it("a separate account sends the typed ID or the QR's text, never both", () => {
    expect(moneySent({ ...pool, holder: "me", account: "separate", promptPay: typed, collections: [] })).toEqual({ tripAccount: "separate", promptPayId: "0812345678", collections: [] });
    expect(moneySent({ ...pool, holder: "me", account: "separate", promptPay: qr, collections: [] })).toEqual({ tripAccount: "separate", promptPayQr: "example-qr-text", collections: [] });
  });

  it("'someone else' sends no account and no Collection, whatever the form still holds", () => {
    for (const account of ["personal", "separate"] as const) {
      expect(moneySent({ ...pool, holder: "later", account, promptPay: typed, collections })).toEqual({ tripAccount: "later", collections: [] });
    }
  });
});

describe("errorsFromIssues", () => {
  it("no Personal account to copy any more (SUC-86): says so, and asks for a separate account's number on the money step", () => {
    expect(errorsFromIssues([{ path: "tripAccount", code: "no_personal" }])).toEqual({ step: "money", errors: { promptPayId: "required" }, tripRefusal: null, noPersonal: true });
    // Any other refusal of the choice has no field to point at: the form shows its generic error.
    expect(errorsFromIssues([{ path: "tripAccount", code: "both" }])).toEqual({ step: "money", errors: {}, tripRefusal: null });
    expect(errorsFromIssues([{ path: "collections", code: "no_account" }])).toEqual({ step: "money", errors: {}, tripRefusal: null });
  });

  it("a QR the server would not read asks to type instead; required stays required", () => {
    expect(errorsFromIssues([{ path: "promptPayId", code: "qr-damaged" }]).errors).toEqual({ promptPayId: "qr" });
    expect(errorsFromIssues([{ path: "promptPayId", code: "qr-not-promptpay" }]).errors).toEqual({ promptPayId: "qr" });
    expect(errorsFromIssues([{ path: "promptPayId", code: "required" }]).errors).toEqual({ promptPayId: "required" });
    expect(errorsFromIssues([{ path: "promptPayId", code: "both" }]).errors).toEqual({ promptPayId: "invalid" });
  });

  it("PromptPay can't be saved right now (SUC-53): says to try again later, on the money step", () => {
    const found = errorsFromIssues([{ path: "promptPayId", code: "unavailable" }]);
    expect(found).toEqual({ step: "money", errors: { promptPayId: "unavailable" }, tripRefusal: null });
    expect(fieldErrorText(getStrings().createTrip.errors, found.errors, "promptPayId")).toBe("บันทึกพร้อมเพย์ไม่ได้ตอนนี้ ลองใหม่ภายหลัง");
  });

  it("opens the earliest step with a problem and puts each issue under its field", () => {
    expect(
      errorsFromIssues([
        { path: "promptPayId", code: "custom" },
        { path: "details.endDate", code: "custom" },
        { path: "details.name", code: "too_big" },
      ]),
    ).toEqual({ step: "details", errors: { promptPayId: "invalid", dates: "beforeStart", name: "required" }, tripRefusal: null });
    expect(errorsFromIssues([{ path: "look.code", code: "custom" }])).toEqual({
      step: "look",
      errors: { code: "invalid" },
      tripRefusal: null,
    });
  });

  it("puts collection issues under the collection's field on the money step, keeping the server's code", () => {
    expect(
      errorsFromIssues([
        { path: "collections.1.dueDate", code: "past" },
        { path: "collections.0.amount", code: "too_small" },
        { path: "collections.0.dueDate", code: "invalid_type" },
      ]),
    ).toEqual({
      step: "money",
      errors: { "collections.1.dueDate": "past", "collections.0.amount": "too_small", "collections.0.dueDate": "invalid" },
      tripRefusal: null,
    });
  });

  it("reports the open-Trip cap and the hourly limit (SUC-40) on the money step", () => {
    expect(errorsFromIssues([{ path: "trip", code: "too_many_trips" }])).toEqual({
      step: "money",
      errors: {},
      tripRefusal: "tooManyTrips",
    });
    expect(errorsFromIssues([{ path: "trip", code: "rate_limited" }])).toEqual({
      step: "money",
      errors: {},
      tripRefusal: "rateLimited",
    });
    // A create that lost a race (`busy`) is no refusal: the form shows its generic "try again".
    expect(errorsFromIssues([{ path: "trip", code: "busy" }])).toEqual({ step: "money", errors: {}, tripRefusal: null });
  });
});

// ---------------------------------------------------------------- SUC-93: Trip input limits

describe("the Trip input limits on the details step (SUC-93): the form mirrors the server's checks", () => {
  const TODAY = "2026-12-06";
  const withDetails = (patch: Partial<CreateTripDraft["details"]>) => ({ ...draft, details: { ...draft.details, ...patch } });
  const t = { th: getStrings("th").createTrip.errors, en: getStrings("en").createTrip.errors };

  it("checkStep: dates too far from today, and a range over 366 days", () => {
    expect(checkStep("details", draft, TODAY)).toEqual({});
    expect(checkStep("details", withDetails({ startDate: "2024-12-30", endDate: "2025-01-03" }), TODAY)).toEqual({ dates: "tooFar" });
    expect(checkStep("details", withDetails({ startDate: "2029-12-30", endDate: "2030-01-02" }), TODAY)).toEqual({ dates: "tooFar" });
    expect(checkStep("details", withDetails({ startDate: "2027-01-01", endDate: "2028-01-01" }), TODAY)).toEqual({});
    expect(checkStep("details", withDetails({ startDate: "2027-01-01", endDate: "2028-01-02" }), TODAY)).toEqual({ dates: "tooLong" });
    // Both at once: the same one the server reports first.
    expect(checkStep("details", withDetails({ startDate: "2024-06-01", endDate: "2026-06-01" }), TODAY)).toEqual({ dates: "tooFar" });
  });

  it("checkStep: a character that can't be used, in the name or the destination", () => {
    expect(checkStep("details", withDetails({ name: "ญี่ปุ่น\u202Eหน้าหนาว" }), TODAY)).toEqual({ name: "badCharacter" });
    expect(checkStep("details", withDetails({ destination: "Tok\u00ADyo" }), TODAY)).toEqual({ destination: "badCharacter" });
    expect(checkStep("details", withDetails({ name: "ทริป\uFEFFทะเล", destination: "Tok\u200Eyo" }), TODAY)).toEqual({ name: "badCharacter", destination: "badCharacter" });
    // A ZWJ emoji and tone marks are fine.
    expect(checkStep("details", withDetails({ name: "ก๊วนเพื่อนซี้ \uD83D\uDC68\u200D\uD83D\uDC69" }), TODAY)).toEqual({});
  });

  it("errorsFromIssues: the server's codes land on the right field, on the details step", () => {
    expect(errorsFromIssues([{ path: "details.name", code: "bad_character" }])).toMatchObject({ step: "details", errors: { name: "badCharacter" } });
    expect(errorsFromIssues([{ path: "details.destination", code: "bad_character" }])).toMatchObject({ step: "details", errors: { destination: "badCharacter" } });
    expect(errorsFromIssues([{ path: "details.startDate", code: "too_far" }])).toMatchObject({ step: "details", errors: { dates: "tooFar" } });
    expect(errorsFromIssues([{ path: "details.endDate", code: "too_far" }])).toMatchObject({ step: "details", errors: { dates: "tooFar" } });
    expect(errorsFromIssues([{ path: "details.endDate", code: "too_long" }])).toMatchObject({ step: "details", errors: { dates: "tooLong" } });
    // The codes from before the limits keep their meaning.
    expect(errorsFromIssues([{ path: "details.name", code: "too_small" }]).errors).toEqual({ name: "required" });
    expect(errorsFromIssues([{ path: "details.startDate", code: "custom" }]).errors).toEqual({ dates: "required" });
    expect(errorsFromIssues([{ path: "details.endDate", code: "custom" }]).errors).toEqual({ dates: "beforeStart" });
  });

  it("the words under the field are the designer's (Jira 12335), in Thai and English", () => {
    expect(fieldErrorText(t.th, { dates: "tooLong" }, "dates")).toBe("ทริปยาวได้ไม่เกิน 366 วัน เลือกวันกลับให้ใกล้ขึ้น");
    expect(fieldErrorText(t.en, { dates: "tooLong" }, "dates")).toBe("A trip can be up to 366 days. Pick an earlier end date.");
    expect(fieldErrorText(t.th, { dates: "tooFar" }, "dates")).toBe("วันที่ไกลจากวันนี้เกินไป เลือกวันที่ใกล้กว่านี้");
    expect(fieldErrorText(t.en, { dates: "tooFar" }, "dates")).toBe("These dates are too far from today. Pick dates closer to now.");
    for (const field of ["name", "destination"] as const) {
      expect(fieldErrorText(t.th, { [field]: "badCharacter" as const }, field)).toBe("มีอักขระที่ใช้ไม่ได้ ซึ่งมักมากับข้อความที่วางมา ลบแล้วพิมพ์ใหม่");
      expect(fieldErrorText(t.en, { [field]: "badCharacter" as const }, field)).toBe("This has a character that can't be used, often from pasted text. Delete it and type it again.");
    }
    // The older messages are as they were.
    expect(fieldErrorText(t.th, { name: "required" }, "name")).toBe(t.th.name);
    expect(fieldErrorText(t.th, { dates: "beforeStart" }, "dates")).toBe(t.th.beforeStart);
  });
});

// SUC-111: a round can repeat weekly or monthly until a last date or a target (ADR 0012's rules).
describe("repeating rounds (SUC-111)", () => {
  const round = (over: Partial<CollectionDraft> = {}): CollectionDraft => ({
    key: 1,
    amount: "500",
    dueDate: "2027-01-01",
    repeat: "weekly",
    untilDate: "2027-01-22",
    target: "",
    ...over,
  });
  const personal = { ...draft, account: "personal" as const, promptPay: { kind: "typed" as const, text: "" } };
  const money = (collections: CollectionDraft[]) => checkStep("money", { ...personal, collections });

  it("a new round starts once, with its last date at the Trip's start", () => {
    expect(newCollectionDraft(3, "2027-04-03")).toEqual({ key: 3, amount: "", dueDate: "", repeat: "once", untilDate: "2027-04-03", target: "" });
  });

  it("a plan that can be made passes", () => {
    expect(money([round()])).toEqual({});
    expect(money([round({ repeat: "monthly", untilDate: "", target: "1,200" })])).toEqual({});
  });

  it("points at the stop that's wrong", () => {
    expect(money([round({ untilDate: "", target: "" })])).toEqual({ "collections.0.stop": "required" });
    expect(money([round({ untilDate: "2026-12-31" })])).toEqual({ "collections.0.untilDate": "before_first" });
    expect(money([round({ untilDate: "2027-12-31" })])).toEqual({ "collections.0.stop": "too_many" });
    expect(money([round({ target: "abc" })])).toEqual({ "collections.0.target": "invalid" });
    expect(money([round(), round({ key: 2 }), round({ key: 3 }), round({ key: 4 })])).toEqual({ "collections.3.stop": "too_many_plans" });
    const long = round({ untilDate: "2027-06-11" }); // 24 weeks
    expect(money([long, { ...long, key: 2 }])).toEqual({ "collections.1.stop": "too_big" });
  });

  it("a one-off round ignores the stops it no longer shows", () => {
    expect(money([round({ repeat: "once", untilDate: "", target: "abc" })])).toEqual({});
  });

  it("sends a repeating round's stops, and a one-off round as before", () => {
    const sent = moneySent({ ...pool, holder: "me", account: "personal", promptPay: { kind: "typed", text: "" }, collections: [round({ target: "2,000" }), round({ repeat: "once" })] });
    expect(sent.collections).toEqual([
      { amount: "500", dueDate: "2027-01-01", repeat: "weekly", untilDate: "2027-01-22", target: "2,000" },
      { amount: "500", dueDate: "2027-01-01" },
    ]);
  });

  it("maps the server's stop codes to the round's fields", () => {
    expect(errorsFromIssues([{ path: "collections.2.stop", code: "too_big" }]).errors).toEqual({ "collections.2.stop": "too_big" });
    expect(errorsFromIssues([{ path: "collections.0.untilDate", code: "before_first" }]).errors).toEqual({ "collections.0.untilDate": "before_first" });
  });
});

describe("a Trip with no pool (SUC-113)", () => {
  const noPool = { ...draft, moneyMode: "log" as const, collections: [newCollectionDraft(1, "2027-04-03")] };

  it("checks only the budget: the sheet names the problem, this only stops a shared one with no amount", () => {
    expect(checkStep("money", noPool)).toEqual({});
    expect(checkStep("money", { ...noPool, budget: { type: "split", amount: "" } })).toEqual({ budget: "invalid" });
    expect(checkStep("money", { ...noPool, budget: { type: "private", amount: "" } })).toEqual({});
  });

  it("sends the choice and the budget, and nothing typed for a pool before it", () => {
    expect(moneySent(noPool)).toEqual({ moneyMode: "log", tripAccount: "later", collections: [] });
    expect(moneySent({ ...noPool, moneyMode: "treat", budget: { type: "trip", amount: "20,000" } })).toEqual({
      moneyMode: "treat",
      budget: { type: "trip", amount: "20,000" },
      tripAccount: "later",
      collections: [],
    });
  });

  it("a pool Trip sends neither", () => {
    const sent = moneySent({ ...draft, budget: { type: "trip", amount: "20,000" } });
    expect(sent).not.toHaveProperty("moneyMode");
    expect(sent).not.toHaveProperty("budget");
  });
});
