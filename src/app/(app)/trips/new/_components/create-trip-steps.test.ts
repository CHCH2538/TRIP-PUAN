import { describe, expect, it } from "vitest";
import { getStrings } from "@/strings";
import { checkStep, errorsFromIssues, type CreateTripDraft } from "./create-trip-steps";
import { fieldErrorText } from "./field-error-text";

const draft: CreateTripDraft = {
  details: { name: "โตเกียว 5 วัน", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
  look: { code: "HND", typed: false, theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
  promptPay: { kind: "typed", text: "081-234-5678" },
  collections: [],
};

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

  it("money: each planned collection needs an amount above ฿0 and a due date", () => {
    const collections = [
      { key: 1, amount: "10,000", dueDate: "2027-01-15" },
      { key: 2, amount: "", dueDate: "" },
      { key: 3, amount: "ten", dueDate: "2027-03-01" },
      { key: 4, amount: "0", dueDate: "2027-03-01" },
    ];
    expect(checkStep("money", { ...draft, collections })).toEqual({
      "collections.1.amount": "required",
      "collections.1.dueDate": "required",
      "collections.2.amount": "invalid",
      "collections.3.amount": "too_small",
    });
  });
});

describe("errorsFromIssues", () => {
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
