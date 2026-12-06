import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fake, memberIdOf, prae, resetSlipTrip, setup } from "@/test/slip-trip";
import { deleteCollection } from "./collections";
import { ForbiddenError } from "./mutation";
import { TABLES } from "./schema";

// SUC-57 L7: a payment (a Slip, a record by hand) that lands while a Collection is being deleted keeps
// the Collection, so the payment never points at nothing and drops out of the review queue.
beforeEach(resetSlipTrip);
afterEach(() => vi.restoreAllMocks());

describe("deleteCollection: a payment arriving meanwhile (SUC-57 L7)", () => {
  it("is refused when a payment lands after the first check, and nothing is deleted", async () => {
    const { tripId, collectionId } = await setup();
    // The Slip lands while the delete is already being written.
    const deleteRow = fake.db.deleteRow.bind(fake.db);
    vi.spyOn(fake.db, "deleteRow").mockImplementation(async (params) => {
      const { tableId } = params as unknown as { tableId: string };
      if (tableId === TABLES.collections && fake.tables(TABLES.payments).length === 0) {
        fake.tables(TABLES.payments).push({ $id: "late", tripId, collectionId, memberId: memberIdOf("กาย"), amountSatang: 1_000_000, status: "waiting" });
      }
      return deleteRow(params as never);
    });

    await expect(deleteCollection.execute(prae(), { tripId, collectionId })).rejects.toBeInstanceOf(ForbiddenError);
    expect(fake.tables(TABLES.collections).map((c) => c.$id)).toContain(collectionId);
    expect(fake.tables(TABLES.changeHistory).map((c) => c.action)).not.toContain("collection_deleted");
    expect(fake.openTransactions()).toBe(0);
  });

  it("still deletes a Collection nothing was paid against", async () => {
    const { tripId, collectionId } = await setup();
    await deleteCollection.execute(prae(), { tripId, collectionId });
    expect(fake.tables(TABLES.collections).map((c) => c.$id)).not.toContain(collectionId);
  });
});
