import { describe, expect, it } from "vitest";
import {
  OWING_MEMBERS_MIN_FOR_GROUP_AMOUNT,
  PAYERS_MIN_FOR_GROUP_AMOUNT,
  groupMayShowAmounts,
  groupMayShowPerPersonAmount,
  groupPayerName,
  type GroupPayerName,
} from "./group-disclosure";

describe("groupMayShowPerPersonAmount (H1)", () => {
  it("never with fewer than 2 Members who owe: the amount would be that one Member's", () => {
    expect(OWING_MEMBERS_MIN_FOR_GROUP_AMOUNT).toBe(2);
    expect(groupMayShowPerPersonAmount(0)).toBe(false);
    expect(groupMayShowPerPersonAmount(1)).toBe(false);
  });

  it("from 2 Members who owe", () => {
    expect(groupMayShowPerPersonAmount(2)).toBe(true);
    expect(groupMayShowPerPersonAmount(6)).toBe(true);
  });
});

describe("groupMayShowAmounts (M6)", () => {
  it("never with fewer than 3 payers: with 2, each can work out the other's amount", () => {
    expect(PAYERS_MIN_FOR_GROUP_AMOUNT).toBe(3);
    expect(groupMayShowAmounts(0)).toBe(false);
    expect(groupMayShowAmounts(1)).toBe(false);
    expect(groupMayShowAmounts(2)).toBe(false);
  });

  it("from 3 payers", () => {
    expect(groupMayShowAmounts(3)).toBe(true);
    expect(groupMayShowAmounts(10)).toBe(true);
  });
});

describe("groupPayerName (H1 on a group's Pool log row, SUC-67)", () => {
  it("names the payer of a Collection 2 or more Members owe", () => {
    expect(groupPayerName("นุ่น", 2)).toBe("นุ่น");
    expect(groupPayerName("นุ่น", 6)).toBe("นุ่น");
  });

  it("names nobody for a Collection one Member owes: the row would tell their top-up", () => {
    expect(groupPayerName("นุ่น", 1)).toBeNull();
    expect(groupPayerName("นุ่น", 0)).toBeNull();
  });

  it("is the only way to make a name a group row may carry", () => {
    // @ts-expect-error a plain string is not a name the rule has passed
    const name: GroupPayerName = "นุ่น";
    expect(name).toBe("นุ่น");
  });
});
