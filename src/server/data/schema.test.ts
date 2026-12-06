import { describe, expect, it } from "vitest";
import { BANK_CODES } from "@/domain/bank-account";
import { RECEIVING_METHOD_KINDS } from "@/domain/receiving-method";
import { PROMPTPAY_COLUMNS, SEALED_PROMPTPAY_ID_MAX_LENGTH, SEALED_TEXT_MAX_LENGTH } from "../crypto/promptpay-envelope";
import { SCHEMA } from "./schema";

/** Every column holding a PromptPay ID: promptPayId, and SUC-62's pendingPromptPayId. */
const promptPayColumns = () => SCHEMA.flatMap((t) => t.columns.filter((c) => /^(pendingP|p)romptPayId$/.test(c.key)).map((c) => ({ table: t.id, c })));

/** ADR 0008: every column holding an encrypted bank account number or name, in use or waiting. */
const bankColumns = (what: "Number" | "Name") =>
  SCHEMA.flatMap((t) => t.columns.filter((c) => new RegExp(`^(pendingB|b)ankAccount${what}$`).test(c.key)).map((c) => ({ table: t.id, c })));

describe("schema", () => {
  it("every promptPayId column fits a 15-digit e-Wallet ID (SUC-48)", () => {
    const columns = promptPayColumns();
    expect(columns.length).toBeGreaterThan(0);
    for (const { c } of columns) expect(c.type === "varchar" && c.size >= 15).toBe(true);
  });

  it("every promptPayId column fits an encrypted e-Wallet ID (SUC-53)", () => {
    for (const { c } of promptPayColumns()) expect(c.type === "varchar" && c.size >= SEALED_PROMPTPAY_ID_MAX_LENGTH).toBe(true);
  });

  it("every bank account number column fits an encrypted 15-digit number, every name column the longest encrypted name (ADR 0008)", () => {
    expect(bankColumns("Number").length).toBeGreaterThan(0);
    expect(bankColumns("Name").length).toBeGreaterThan(0);
    for (const { c } of bankColumns("Number")) expect(c.type === "varchar" && c.size >= SEALED_PROMPTPAY_ID_MAX_LENGTH).toBe(true);
    for (const { c } of bankColumns("Name")) expect(c.type === "varchar" && c.size >= SEALED_TEXT_MAX_LENGTH).toBe(true);
  });

  it("the cipher knows exactly the encrypted columns the schema has (SUC-53, ADR 0008)", () => {
    const inSchema = [...promptPayColumns(), ...bankColumns("Number"), ...bankColumns("Name")];
    expect(PROMPTPAY_COLUMNS.map((c) => `${c.tableId}.${c.key}`).toSorted()).toEqual(inSchema.map(({ table, c }) => `${table}.${c.key}`).toSorted());
    // The name bound into each encrypted value is the column's own.
    for (const c of PROMPTPAY_COLUMNS) expect(c.column).toBe(`${c.tableId}.${c.key}`);
    // A name is text, everything else digits.
    for (const c of PROMPTPAY_COLUMNS) expect(c.holds).toBe(/AccountName$/.test(c.key) ? "text" : "digits");
  });

  it("a bank code column fits every code on the list, and a Receiving method column takes exactly the two kinds (ADR 0008)", () => {
    const columns = SCHEMA.flatMap((t) => t.columns);
    const codes = columns.filter((c) => /^(pendingB|b)ankCode$/.test(c.key));
    expect(codes.length).toBeGreaterThan(0);
    for (const c of codes) expect(c.type === "varchar" && BANK_CODES.every((code) => code.length <= c.size)).toBe(true);
    const methods = columns.filter((c) => /^(pendingR|r)eceivingMethod$/.test(c.key));
    expect(methods.length).toBeGreaterThan(0);
    for (const c of methods) expect(c.type === "enum" && c.elements).toEqual([...RECEIVING_METHOD_KINDS]);
  });

  it("every column SUC-87 adds is optional: additive only, older rows stay valid", () => {
    const table = SCHEMA.find((t) => t.id === "account_promptpay")!;
    const added = table.columns.filter((c) => /^(pending|bank|receivingMethod)/.test(c.key));
    expect(added).toHaveLength(10);
    for (const c of added) expect(c.required).toBe(false);
  });

  it("every column SUC-86 adds to pool_wallets is optional, and promptPayId stays required: additive only, older rows stay valid", () => {
    const table = SCHEMA.find((t) => t.id === "pool_wallets")!;
    const added = table.columns.filter((c) => /^(pendingB|b)ank|^(pendingR|r)eceivingMethod$/.test(c.key));
    expect(added.map((c) => c.key).toSorted()).toEqual([
      "bankAccountName",
      "bankAccountNumber",
      "bankCode",
      "pendingBankAccountName",
      "pendingBankAccountNumber",
      "pendingBankCode",
      "pendingReceivingMethod",
      "receivingMethod",
    ]);
    for (const c of added) expect(c.required).toBe(false);
    expect(table.columns.find((c) => c.key === "promptPayId")!.required).toBe(true);
  });

  // SUC-84, ADR 0009 section 9 and test 33: additive only.
  it("the own-money flag is an optional boolean, and the Change history enum only gains its three actions", () => {
    const flag = SCHEMA.find((t) => t.id === "pool_expenses")!.columns.find((c) => c.key === "ownMoney")!;
    expect(flag).toEqual({ key: "ownMoney", type: "boolean", required: false });
    const action = SCHEMA.find((t) => t.id === "change_history")!.columns.find((c) => c.key === "action")!;
    expect(action.type === "enum" && action.elements).toEqual(
      expect.arrayContaining(["advance_recorded", "advance_repaid", "own_money_cost_added", "own_money_cost_edited", "own_money_cost_deleted"]),
    );
    // After every older action (additive only: 48 before).
    expect(action.type === "enum" && action.elements.slice(48, 52)).toEqual(["own_money_cost_added", "own_money_cost_edited", "own_money_cost_deleted", "pool_take_back"]);
  });

  // SUC-84 PR 3, ADR 0009 section 9 and test 33: the take-back's one new column is optional.
  it("a take-back's group ID is an optional varchar 36 on advance_repayments", () => {
    const column = SCHEMA.find((t) => t.id === "advance_repayments")!.columns.find((c) => c.key === "takeBackId")!;
    expect(column).toEqual({ key: "takeBackId", type: "varchar", size: 36, required: false });
  });

  // SUC-85, ADR 0010 section 8 and test 34: two new tables, every new column optional where the ADR says
  // so, and the Change history enum only gains its eight actions, at the end.
  it("has the two Side payment tables and the Change history enum only gains eight actions at the end", () => {
    const payments = SCHEMA.find((t) => t.id === "side_expense_payments")!;
    const items = SCHEMA.find((t) => t.id === "side_expense_payment_items")!;
    const byKey = (t: typeof payments) => Object.fromEntries(t.columns.map((c) => [c.key, c]));
    expect(Object.keys(byKey(payments)).toSorted()).toEqual(
      ["amountSatang", "confirmedAt", "confirmedByMemberId", "fromMemberId", "itemCount", "notReceivedAt", "sentAt", "status", "step", "toMemberId", "tripId"].toSorted(),
    );
    for (const key of ["sentAt", "notReceivedAt", "confirmedAt", "confirmedByMemberId"]) expect(byKey(payments)[key]!.required).toBe(false);
    for (const key of ["tripId", "fromMemberId", "toMemberId", "amountSatang", "itemCount", "status", "step"]) expect(byKey(payments)[key]!.required).toBe(true);
    expect(byKey(payments).status).toEqual({ key: "status", type: "enum", required: true, elements: ["to_pay", "sent", "confirmed", "cancelled"] });
    expect(byKey(payments).itemCount).toMatchObject({ min: 1, max: 49 });
    expect(Object.keys(byKey(items)).toSorted()).toEqual(["amountSatang", "fromMemberId", "paymentId", "sideExpenseId", "tripId"]);
    expect(items.indexes.map((i) => i.key).toSorted()).toEqual(["payment", "side_expense", "trip"]);
    expect(payments.indexes).toEqual([{ key: "trip", type: "key", columns: ["tripId"] }]);
    const action = SCHEMA.find((t) => t.id === "change_history")!.columns.find((c) => c.key === "action")!;
    expect(action.type === "enum" && action.elements.slice(52)).toEqual([
      "side_payment_created",
      "side_payment_sent",
      "side_payment_sent_undone",
      "side_payment_not_received",
      "side_payment_confirmed",
      "side_payment_confirmed_on_behalf",
      "side_payment_cancelled",
      "side_payments_cancelled",
    ]);
  });

  // SUC-84, ADR 0009 section 9 and test 33: the digest's table is new, so nothing existing changes.
  it("the push log's type enum only gains pool-digest, at the end", () => {
    const type = SCHEMA.find((t) => t.id === "push_log")!.columns.find((c) => c.key === "messageType")!;
    expect(type.type === "enum" && type.elements).toEqual(["reminder", "slip-confirmed", "slip-rejected", "celebration", "receiving-account", "pool-digest"]);
  });

  // SUC-95: the per-person cap on own-account notices needs one optional column and its index.
  it("the push log only gains the optional ownAccountKey column and its index", () => {
    const table = SCHEMA.find((t) => t.id === "push_log")!;
    expect(table.columns.map((c) => c.key)).toEqual(["month", "recipientCount", "messageType", "ownAccountKey"]);
    expect(table.columns.find((c) => c.key === "ownAccountKey")).toMatchObject({ type: "varchar", size: 80, required: false });
    expect(table.indexes.map((i) => i.key)).toEqual(["month", "ownAccountKey"]);
  });

  it("digests_sent holds counts and a result only, one row per Trip and Bangkok day", () => {
    const table = SCHEMA.find((t) => t.id === "digests_sent")!;
    expect(table.columns.map((c) => c.key)).toEqual(["tripId", "date", "expenseCount", "payBackCount", "takeBackCount", "result"]);
    // The result is empty while the push is under way; the rest is written with the row.
    expect(table.columns.filter((c) => !c.required).map((c) => c.key)).toEqual(["result"]);
    const counts = table.columns.filter((c) => c.key.endsWith("Count"));
    for (const c of counts) expect(c.type === "integer" && c.min).toBe(0);
    expect(table.indexes).toContainEqual({ key: "trip_date", type: "unique", columns: ["tripId", "date"] });
  });
});
