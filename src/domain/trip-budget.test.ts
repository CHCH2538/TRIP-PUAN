import { describe, expect, it } from "vitest";
import { budgetParts, endsUpPaying, hiddenKindOn, isPaidBack, splitBudgetUse, type SpentBill } from "./trip-budget";

const share = (memberId: string, satang: number) => ({ memberId, satang });
const plain: SpentBill = { paidByMemberId: "a", satang: 300, kind: null, shares: [share("a", 100), share("b", 100), share("c", 100)] };
const treat: SpentBill = { ...plain, kind: "treat" };
const hiddenAmount: SpentBill = { paidByMemberId: "b", satang: 50, kind: "hidden_amount", shares: [share("b", 50)] };
const hiddenItem: SpentBill = { ...hiddenAmount, satang: 70, kind: "hidden_item", shares: [share("b", 70)] };

describe("trip-budget", () => {
  it("a bill is paid back unless it is a treat, hidden, or for the payer alone", () => {
    expect(isPaidBack(plain, ["a", "b"])).toBe(true);
    expect(isPaidBack(treat, ["a", "b"])).toBe(false);
    expect(isPaidBack(hiddenAmount, ["b"])).toBe(false);
    expect(isPaidBack(plain, ["a"])).toBe(false);
  });

  it("hiding shows whose the bill is only on a split budget", () => {
    expect([null, "trip", "private", "split"].map((t) => hiddenKindOn(t as Parameters<typeof hiddenKindOn>[0]))).toEqual(["hidden_amount", "hidden_amount", "hidden_amount", "hidden_item"]);
  });

  it("spending belongs to whoever ends up paying: a treat is all the payer's", () => {
    expect([...endsUpPaying([plain, treat, hiddenAmount])]).toEqual([["a", 400], ["b", 150], ["c", 100]]);
  });

  it("a split budget counts a bill against the people it was for, treated or not", () => {
    expect([...splitBudgetUse([plain, treat], "a").byMember]).toEqual([["a", 200], ["b", 200], ["c", 200]]);
  });

  it("a bill hidden before the split stays nobody's for the others, and the payer's own for them", () => {
    const seenByA = splitBudgetUse([hiddenAmount, hiddenItem], "a");
    expect([[...seenByA.byMember], seenByA.personalSatang]).toEqual([[["b", 70]], 50]);
    const seenByB = splitBudgetUse([hiddenAmount, hiddenItem], "b");
    expect([[...seenByB.byMember], seenByB.personalSatang]).toEqual([[["b", 120]], 0]);
  });

  it("parts are equal until edited ones add up to the budget", () => {
    const members = (...amounts: Array<number | null>) => amounts.map((satang, i) => ({ memberId: `m${i}`, satang }));
    expect(budgetParts(1000, members(null, null, null))).toEqual({ parts: [{ memberId: "m0", satang: 334 }, { memberId: "m1", satang: 333 }, { memberId: "m2", satang: 333 }], isEqual: true });
    expect(budgetParts(1000, members(700, 300, null))).toEqual({ parts: [{ memberId: "m0", satang: 700 }, { memberId: "m1", satang: 300 }, { memberId: "m2", satang: 0 }], isEqual: false });
    // Someone with a part left: what is stored no longer adds up.
    expect(budgetParts(1000, members(700, null)).isEqual).toBe(true);
    expect(budgetParts(1000, [])).toEqual({ parts: [], isEqual: true });
  });
});
