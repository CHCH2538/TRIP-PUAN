import { describe, expect, it } from "vitest";
import { addExpenseOptions, anyAddExpense } from "./add-expense";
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
