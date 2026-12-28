import { describe, expect, it } from "vitest";
import { isHolderChangeFlagged, mayOpenSlip } from "./slips";

const collectionCreatedAt = "2027-01-10T05:00:00.000+00:00";

describe("isHolderChangeFlagged", () => {
  it("flags a Slip when the Money holder took over after the Collection was made", () => {
    expect(isHolderChangeFlagged({ holderSince: "2027-01-12T00:00:00.000Z", collectionCreatedAt })).toBe(true);
  });

  it("does not flag when the holder was already holder, or since the Trip began (no holderSince)", () => {
    expect(isHolderChangeFlagged({ holderSince: "2027-01-01T00:00:00.000Z", collectionCreatedAt })).toBe(false);
    expect(isHolderChangeFlagged({ holderSince: "2027-01-10T05:00:00.000Z", collectionCreatedAt })).toBe(false);
    expect(isHolderChangeFlagged({ holderSince: null, collectionCreatedAt })).toBe(false);
  });

  it("drops the flag only for a bank-verified transfer to this holder at or after they took over", () => {
    const holderSince = "2027-01-12T00:00:00.000Z";
    const verified = (verifiedTransferAt: string, matchesHolder: boolean) =>
      isHolderChangeFlagged({ holderSince, collectionCreatedAt, verifiedTransferAt, receiver: { matchesHolder } });
    expect(verified("2027-01-12T00:00:00.000Z", true)).toBe(false);
    expect(verified("2027-01-11T23:59:59.000Z", true)).toBe(true);
    expect(verified("2027-01-13T00:00:00.000Z", false)).toBe(true);
    expect(isHolderChangeFlagged({ holderSince, collectionCreatedAt, verifiedTransferAt: "2027-01-13T00:00:00.000Z" })).toBe(true);
  });
});

describe("mayOpenSlip (SUC-117)", () => {
  const rule = (viewerMemberId: string, holderMemberId: string | null = "holder") => mayOpenSlip({ viewerMemberId, senderMemberId: "sender", holderMemberId });

  it("is the sender and the Money holder, nobody else", () => {
    expect(rule("sender")).toBe(true);
    expect(rule("holder")).toBe(true);
    expect(rule("creator")).toBe(false);
  });

  it("is the sender alone when no Pool wallet names a holder", () => {
    expect(rule("sender", null)).toBe(true);
    expect(rule("holder", null)).toBe(false);
  });
});
