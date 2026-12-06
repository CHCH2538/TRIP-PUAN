import { describe, expect, it } from "vitest";
import { addExpenseOptions, anyAddExpense, backFromMine, fromMineHref, isFromMine } from "./add-expense";
import type { HomePhase } from "./types";

const creator = { isCreator: true, isMoneyHolder: false };
const holder = { isCreator: false, isMoneyHolder: true };
const member = { isCreator: false, isMoneyHolder: false };

describe("addExpenseOptions: the rules of the three target forms, read from the home's own view", () => {
  // Role × phase: who is offered what while the Trip takes changes.
  it.each<[string, typeof creator, HomePhase]>([
    ["the Trip creator", creator, "pre-trip"],
    ["the Trip creator", creator, "trip"],
    ["the Trip creator", creator, "settling"],
    ["the Money holder", holder, "pre-trip"],
    ["the Money holder", holder, "trip"],
    ["the Money holder", holder, "settling"],
  ])("%s, %s: all three", (_who, viewer, phase) => {
    expect(addExpenseOptions({ viewer, phase })).toEqual({ pool: true, advance: true, side: true });
  });

  it.each<HomePhase>(["pre-trip", "trip", "settling"])("a plain Member, %s: Advance and Side expense, never a Pool expense", (phase) => {
    const options = addExpenseOptions({ viewer: member, phase });
    expect(options).toEqual({ pool: false, advance: true, side: true });
    expect(anyAddExpense(options)).toBe(true);
  });

  it.each([creator, holder, member])("a Closed Trip: nothing, for anyone", (viewer) => {
    const options = addExpenseOptions({ viewer, phase: "closed" });
    expect(options).toEqual({ pool: false, advance: false, side: false });
    expect(anyAddExpense(options)).toBe(false);
  });

  it.each([creator, holder, member])("an archived Trip: nothing, for anyone", (viewer) => {
    expect(anyAddExpense(addExpenseOptions({ viewer, phase: "trip", archived: true }))).toBe(false);
  });

  it.each([creator, holder, member])("a Left member: nothing (the Trip is view-only for them)", (viewer) => {
    expect(anyAddExpense(addExpenseOptions({ viewer: { ...viewer, isLeft: true }, phase: "trip" }))).toBe(false);
  });
});

describe("from=mine: a form opened from the เพิ่มรายจ่าย sheet closes back to the Trip home", () => {
  it("allows one word only, never a URL", () => {
    expect(isFromMine("mine")).toBe(true);
    for (const other of [undefined, "", "pay", "Mine", "mine ", ["mine"], ["mine", "mine"], "/trips/t1", "https://example.com", "//example.com", 1, null]) {
      expect(isFromMine(other)).toBe(false);
    }
  });

  it("adds from=mine after any query the link already has", () => {
    expect(fromMineHref("/trips/t1/pool-log?expense=new")).toBe("/trips/t1/pool-log?expense=new&from=mine");
    expect(fromMineHref("/trips/t1/side-expenses")).toBe("/trips/t1/side-expenses?from=mine");
  });

  it("closes to the Trip home when opened from the sheet, else to its own fallback", () => {
    expect(backFromMine("mine", "/trips/t1", "/trips/t1/pool-log")).toBe("/trips/t1");
    for (const other of [undefined, "pay", ["mine"], "https://example.com"]) {
      expect(backFromMine(other, "/trips/t1", "/trips/t1/pool-log")).toBe("/trips/t1/pool-log");
    }
  });
});
