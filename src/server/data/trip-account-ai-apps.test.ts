import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signedInJustNow as fresh } from "@/test/fresh-sign-in";
import { at, fake, guy, memberIdOf, prae, resetSlipTrip, ton } from "@/test/slip-trip";
import { callTool, type CallerApp } from "../mcp/registry";
import { TOOLS } from "../mcp/tools";
import { createCollection } from "./collections";
import { joinTrip } from "./members";
import { recordPoolExpense } from "./pool-expenses";
import { changeReceivingAccount } from "./pool-wallets";
import { startSettlement, tripBankAccountInSettlementOf } from "./settlement";
import { createTrip } from "./trips";

/**
 * SUC-86 rule 7, ADR 0008 section 8: no tool of an AI app returns anything of a Trip account that is a
 * bank account: not the number, not the account name, not even the masked details a payer's page shows.
 * src/server/mcp/tools.test.ts keeps the same for a PromptPay ID. Here, and not there, because this
 * ticket added the bank account to the Trip: every read tool is called for real, for every Member, on a
 * Trip whose payers are being sent to a bank account and whose next one is waiting.
 */

// Obviously fake test values only (the repo is public).
const BANK = { receivingMethod: "bank", bankCode: "004", bankAccountNumber: "1234567890", bankAccountName: "บุญมา สมใจ" } as const;
/** A known app (the most any app gets), and an unverified one (ADR 0007), as /api/mcp names them from the grant. */
const KNOWN_APP: CallerApp = { unverified: false, limitKey: "https://known-app.example/client-metadata" };
const UNVERIFIED_APP: CallerApp = { unverified: true, limitKey: "https://unverified-app.example/client-metadata" };
const NEXT_BANK = { receivingMethod: "bank", bankCode: "014", bankAccountNumber: "5550001112", bankAccountName: "Somchai Testname" } as const;

beforeEach(resetSlipTrip);
afterEach(() => vi.useRealTimers());

describe("AI apps and a bank Trip account", () => {
  it("no read tool returns the number, the name or the masked details, to anyone in the Trip", async () => {
    at("2026-12-01T03:00:00.000Z");
    const { tripId } = await createTrip.execute(ton(), {
      details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
      look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
      ...BANK,
    });
    const token = fake.tables("invites")[0]!.token as string;
    for (const ctx of [prae(), guy()]) await joinTrip.execute(ctx, { token });
    const { collectionId } = await createCollection.execute(ton(), { tripId, amount: "500", dueDate: "2027-01-15" });
    const { expenseId } = await recordPoolExpense.execute(ton(), { tripId, title: "ที่พัก", amount: "900", spentOn: "2026-12-01", categoryId: "other", note: "", chargedTo: "all" });
    // Money has moved, so the next account waits: a waiting one must not come out either.
    expect((await changeReceivingAccount.execute(fresh(ton()), { tripId, ...NEXT_BANK })).effectiveAt).not.toBeNull();
    at("2027-04-10T03:00:00.000Z");
    await startSettlement.execute(ton(), { tripId });
    // The payer's own page does have the masked details: the tools are checked against a real account.
    expect(await tripBankAccountInSettlementOf(guy(), tripId)).not.toBeNull();

    const out: string[] = [];
    let answered = 0;
    for (const app of [KNOWN_APP, UNVERIFIED_APP]) {
      for (const ctx of [ton(), prae(), guy()]) {
        for (const [name, tool] of TOOLS) {
          if (!tool.hints.readOnlyHint) continue;
          const args = { tripId, collectionId, expenseId, memberId: memberIdOf("กาย") };
          const allowed = Object.keys(tool.args.shape);
          const sent = Object.fromEntries(Object.entries(args).filter(([key]) => allowed.includes(key)));
          const outcome = await callTool(TOOLS, name, sent, { ctx, grantId: randomUUID(), scopes: ["trips:read"], app });
          // A tool that isn't this Member's or this app's to call answers with an error; what it says is checked too.
          if (outcome.kind === "ok") answered += 1;
          out.push(JSON.stringify(outcome));
        }
      }
    }
    const all = out.join("\n");
    expect(answered).toBeGreaterThan(30);
    expect(all).not.toMatch(/1234567890|5550001112|บุญมา|สมใจ|Somchai|Testname/);
    // Nor the masked form, under any name: the keys a masked bank account has, and what history keeps.
    expect(all).not.toMatch(/bankCode|shortName|last4|bankAccount|receivingMethod|xxxx-|bank:0/);
  });
});
