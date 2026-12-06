import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { at, fake, guy, memberIdOf, mint, prae, resetSlipTrip, send, setup, slipImage, slipRow, stranger, ton } from "@/test/slip-trip";
import { withChangeSource } from "../data/change-history";
import type { MutationContext } from "../data/mutation";
import { recordPayment } from "../data/payments";
import type { Scope } from "../oauth/config";
import { callTool, type CallerApp, type Tool, type ToolOutcome } from "./registry";
import { confirmSlipTool, TOOLS, type SlipProof } from "./tools";

/** The write tools (SUC-29 PR 3) against real mutations in the fake DB, through the ctx the MCP route builds. */

const removed = vi.hoisted(() => [] as string[]);
vi.mock("../data/receipt-images", () => ({ appwriteReceiptImages: () => ({ remove: async (id: string) => void removed.push(id) }) }));

/** The app behind the calls here: a known one, as /api/mcp names it from the stored grant. */
const CLAUDE: CallerApp = { unverified: false, limitKey: "https://claude.ai/oauth/mcp-client-metadata" };

const BOTH: Scope[] = ["trips:read", "trips:write"];

/** As /api/mcp calls it: the Change history marked, a fresh grant per call so the write limit stays out of the way. */
const run = (ctx: MutationContext, name: string, args: Record<string, unknown>, scopes: Scope[] = BOTH, tools: ReadonlyMap<string, Tool> = TOOLS) =>
  callTool(tools, name, args, { ctx: { ...ctx, db: withChangeSource(ctx.db, "claude.ai") }, grantId: randomUUID(), scopes, app: CLAUDE });

const dataOf = (outcome: ToolOutcome) => {
  if (outcome.kind !== "ok") throw new Error(`expected ok, got ${JSON.stringify(outcome)}`);
  return outcome.data;
};
const row = (table: string, id: string) => fake.tables(table).find((r) => r.$id === id);

const WRITE_TOOLS = {
  add_member: { destructiveHint: false, idempotentHint: false },
  remove_member: { destructiveHint: true, idempotentHint: true },
  mark_member_left: { destructiveHint: true, idempotentHint: true },
  bring_back_member: { destructiveHint: true, idempotentHint: true },
  create_invite_link: { destructiveHint: true, idempotentHint: false },
  turn_off_invite_link: { destructiveHint: true, idempotentHint: true },
  create_collection: { destructiveHint: false, idempotentHint: false },
  update_collection: { destructiveHint: true, idempotentHint: false },
  delete_collection: { destructiveHint: true, idempotentHint: true },
  confirm_slip: { destructiveHint: true, idempotentHint: true },
  reject_slip: { destructiveHint: true, idempotentHint: true },
  record_pool_expense: { destructiveHint: false, idempotentHint: false },
  update_pool_expense: { destructiveHint: true, idempotentHint: true },
  delete_pool_expense: { destructiveHint: true, idempotentHint: true },
  record_side_expense: { destructiveHint: false, idempotentHint: false },
  update_side_expense: { destructiveHint: true, idempotentHint: true },
  delete_side_expense: { destructiveHint: true, idempotentHint: true },
  start_settlement: { destructiveHint: true, idempotentHint: true },
  mark_transfer_sent: { destructiveHint: false, idempotentHint: true },
};

/** Left out on purpose: the PM's decision for PR 3, and the design note's "never exposed through Claude". */
const EXCLUDED = [
  "record_payment",
  "mark_transfer_received",
  "create_trip",
  "set_my_promptpay",
  "remove_my_promptpay",
  "change_receiving_account",
  "propose_money_holder",
  "accept_money_holder",
  "delete_trip",
  "archive_trip",
  "close_trip",
  "link_group",
  "unlink_group",
  "join_trip",
  "send_slip",
  "attach_receipt",
  "record_advance",
  "void_payment",
];

beforeEach(() => {
  resetSlipTrip();
  removed.length = 0;
});

describe("the write tools in the registry", () => {
  it("are exactly the agreed list, each needing trips:write, with honest hints", () => {
    const writes = [...TOOLS].filter(([, tool]) => !tool.hints.readOnlyHint);
    expect(Object.fromEntries(writes.map(([name, tool]) => [name, tool.hints]))).toEqual(
      Object.fromEntries(Object.entries(WRITE_TOOLS).map(([name, hints]) => [name, { readOnlyHint: false, ...hints }])),
    );
    for (const [, tool] of writes) expect(tool.scope).toBe("trips:write");
    for (const [, tool] of TOOLS) if (tool.hints.readOnlyHint) expect(tool.scope).toBe("trips:read");
  });

  it("leave out recording payments, receiving transfers, creating Trips and everything that moves where money goes", () => {
    for (const name of EXCLUDED) expect([name, TOOLS.has(name)]).toEqual([name, false]);
  });

  it("refuse a read-only grant before anything runs: insufficient_scope, nothing written", async () => {
    const { tripId, collectionId } = await setup();
    const before = JSON.stringify([...["members", "collections", "change_history", "invites", "pool_expenses"].map((t) => fake.tables(t))]);
    for (const name of Object.keys(WRITE_TOOLS)) {
      expect([name, await run(ton(), name, { tripId, collectionId }, ["trips:read"])]).toEqual([name, { kind: "insufficient_scope" }]);
    }
    expect(JSON.stringify([...["members", "collections", "change_history", "invites", "pool_expenses"].map((t) => fake.tables(t))])).toBe(before);
  });

  it("take strict arguments: an unknown one is refused, never ignored", async () => {
    const { tripId } = await setup();
    expect(await run(ton(), "add_member", { tripId, name: "ป๋อง", userId: "U1" })).toEqual({
      kind: "tool_error",
      code: "invalid_input",
      issues: [{ path: "", code: "unrecognized_keys" }],
    });
  });

  describe("fail closed (security, MEDIUM 2): a write counter that can't be reached refuses the write, and nothing is written", () => {
    /** The ctx's database, with the limiter's counter rows for `down` scopes unreachable (the rest works). */
    const limiterDown = (ctx: MutationContext, down: (scope: string) => boolean): MutationContext => ({
      ...ctx,
      db: new Proxy(ctx.db, {
        get(target, key) {
          if (key === "createRow") {
            return async (params: { tableId: string; data: Record<string, unknown> }) => {
              if (params.tableId === "rate_limits" && down(String(params.data.scope))) throw Object.assign(new Error("unreachable"), { code: 503 });
              return target.createRow(params as never);
            };
          }
          const value: unknown = Reflect.get(target, key, target);
          return typeof value === "function" ? value.bind(target) : value;
        },
      }),
    });

    /** The counters a write is checked against, as seen on a working limiter. */
    async function writeCounters(tripId: string): Promise<string[]> {
      const seen = new Set<string>();
      dataOf(await run(limiterDown(ton(), (scope) => (seen.add(scope), false)), "add_member", { tripId, name: "ป๋อง" }));
      return [...seen];
    }

    it("is checked against two counters (a minute and a day), and each one alone fails closed", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { tripId } = await setup();
      const counters = await writeCounters(tripId);
      expect(counters).toHaveLength(2);
      for (const counter of [...counters.map((c) => [c]), counters]) {
        const before = JSON.stringify([fake.tables("members"), fake.tables("change_history")]);
        const outcome = await run(limiterDown(ton(), (scope) => counter.includes(scope)), "add_member", { tripId, name: "ปิ่น" });
        expect([counter, outcome]).toEqual([counter, { kind: "tool_error", code: "rate_limited" }]);
        expect(JSON.stringify([fake.tables("members"), fake.tables("change_history")])).toBe(before);
      }
    });

    it("refuses a money write too: no Pool expense and no Change history row", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { tripId } = await setup();
      const history = fake.tables("change_history").length;
      const outcome = await run(limiterDown(prae(), () => true), "record_pool_expense", {
        tripId,
        title: "ราเมน",
        amountSatang: 10_000,
        spentOn: "2026-12-03",
        categoryId: "food",
        chargedTo: "all",
      });
      expect(outcome).toEqual({ kind: "tool_error", code: "rate_limited" });
      expect(fake.tables("pool_expenses")).toEqual([]);
      expect(fake.tables("change_history")).toHaveLength(history);
    });
  });

  it("keep the mutation's own permission rule: a plain Member or a stranger is refused", async () => {
    const { tripId } = await setup();
    expect(await run(guy(), "add_member", { tripId, name: "ป๋อง" })).toEqual({ kind: "tool_error", code: "forbidden" });
    expect(await run(stranger(), "create_collection", { tripId, amountSatang: 100, dueDate: "2027-02-01" })).toEqual({ kind: "tool_error", code: "forbidden" });
  });
});

describe("each write tool reaches its mutation", () => {
  it("Members: add, remove, mark Left and bring back", async () => {
    const { tripId, collectionId } = await setup();
    dataOf(await run(ton(), "add_member", { tripId, name: "ป๋อง" }));
    expect(fake.tables("members").some((m) => m.name === "ป๋อง" && m.userId === null)).toBe(true);

    dataOf(await run(ton(), "remove_member", { tripId, memberId: memberIdOf("ป๋อง") }));
    expect(fake.tables("members").some((m) => m.name === "ป๋อง")).toBe(false);

    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("มิ้นท์"), amount: "100", receivedDate: "2026-12-03", method: "cash" });
    const mintId = memberIdOf("มิ้นท์");
    dataOf(await run(ton(), "mark_member_left", { tripId, memberId: mintId }));
    expect(row("members", mintId)!.leftAt).toEqual(expect.any(String));
    dataOf(await run(ton(), "bring_back_member", { tripId, memberId: mintId }));
    expect(row("members", mintId)!.leftAt).toBeNull();
  });

  it("Invite link: a new one comes back as the link to share; turning it off stops it", async () => {
    const { tripId } = await setup();
    const { inviteUrl } = dataOf(await run(ton(), "create_invite_link", { tripId }));
    const token = fake.tables("invites")[0]!.token as string;
    expect(inviteUrl).toBe(`https://trippuan.vercel.app/join/${token}`);
    dataOf(await run(ton(), "turn_off_invite_link", { tripId }));
    expect(fake.tables("invites")[0]!.token).toBeNull();
  });

  it("Collections: create with amounts in satang, update, delete", async () => {
    const { tripId } = await setup();
    const { collectionId } = dataOf(
      await run(prae(), "create_collection", { tripId, name: "ค่ารถ", amountSatang: 250_050, dueDate: "2027-02-01", memberAmountsSatang: { [memberIdOf("น้อง")]: 0 } }),
    ) as { collectionId: string };
    expect(row("collections", collectionId)).toMatchObject({ name: "ค่ารถ", amountSatang: 250_050, dueDate: "2027-02-01" });
    expect(fake.tables("collection_amounts").find((a) => a.collectionId === collectionId)).toMatchObject({ memberId: memberIdOf("น้อง"), amountSatang: 0 });

    dataOf(await run(prae(), "update_collection", { tripId, collectionId, name: null, dueDate: "2027-02-10" }));
    expect(row("collections", collectionId)).toMatchObject({ name: null, dueDate: "2027-02-10" });

    dataOf(await run(prae(), "delete_collection", { tripId, collectionId }));
    expect(row("collections", collectionId)).toBeUndefined();
  });

  it("Pool expenses: record, update, delete (and its Receipt photo goes once the delete is saved)", async () => {
    const { tripId } = await setup();
    const { expenseId } = dataOf(
      await run(prae(), "record_pool_expense", { tripId, title: "ราเมน", amountSatang: 100_001, spentOn: "2026-12-03", categoryId: "food", chargedTo: "all" }),
    ) as { expenseId: string };
    expect(row("pool_expenses", expenseId)).toMatchObject({ title: "ราเมน", amountSatang: 100_001, note: null });
    const shares = fake.tables("pool_expense_shares").filter((s) => s.expenseId === expenseId);
    expect(shares.reduce((sum, s) => sum + (s.amountSatang as number), 0)).toBe(100_001);

    const some = [memberIdOf("กาย"), memberIdOf("มิ้นท์")];
    const { version } = dataOf(await run(prae(), "get_pool_expense", { tripId, expenseId }));
    const update = { tripId, expenseId, version, title: "ราเมน", amountSatang: 60_000, spentOn: "2026-12-03", categoryId: "food", note: "ร้านเปิดดึก", chargedTo: "some", memberIds: some };
    dataOf(await run(prae(), "update_pool_expense", update));
    // Seen before that edit: refused, not mixed in.
    expect(await run(prae(), "update_pool_expense", { ...update, amountSatang: 1 })).toMatchObject({ code: "invalid_input", issues: [{ path: "version", code: "changed" }] });
    expect(row("pool_expenses", expenseId)).toMatchObject({ amountSatang: 60_000, note: "ร้านเปิดดึก" });
    expect(fake.tables("pool_expense_shares").filter((s) => s.expenseId === expenseId).map((s) => [s.memberId, s.amountSatang])).toEqual(
      expect.arrayContaining([
        [some[0], 30_000],
        [some[1], 30_000],
      ]),
    );

    row("pool_expenses", expenseId)!.receiptFileId = "receipt-file";
    expect(dataOf(await run(prae(), "delete_pool_expense", { tripId, expenseId }))).toEqual({ done: true });
    expect(row("pool_expenses", expenseId)).toBeUndefined();
    expect(removed).toEqual(["receipt-file"]);
  });

  it("Side expenses: any Member records their own, then updates and deletes it", async () => {
    const { tripId } = await setup();
    const memberIds = [memberIdOf("กาย"), memberIdOf("มิ้นท์")];
    const { sideExpenseId } = dataOf(
      await run(guy(), "record_side_expense", { tripId, title: "แท็กซี่", amountSatang: 30_000, spentOn: "2026-12-03", categoryId: "transport", chargedTo: "some", memberIds }),
    ) as { sideExpenseId: string };
    expect(row("side_expenses", sideExpenseId)).toMatchObject({ title: "แท็กซี่", amountSatang: 30_000, paidByMemberId: memberIds[0] });

    const update = { tripId, sideExpenseId, title: "แท็กซี่", amountSatang: 40_000, spentOn: "2026-12-03", categoryId: "transport", note: null, chargedTo: "some", memberIds };
    expect(await run(mint(), "update_side_expense", update)).toEqual({ kind: "tool_error", code: "forbidden" });
    dataOf(await run(guy(), "update_side_expense", update));
    expect(row("side_expenses", sideExpenseId)).toMatchObject({ amountSatang: 40_000 });

    dataOf(await run(guy(), "delete_side_expense", { tripId, sideExpenseId }));
    expect(row("side_expenses", sideExpenseId)).toBeUndefined();
  });

  it("Settlement: start it, then a payer marks their transfer sent", async () => {
    const { tripId } = await setup();
    await run(prae(), "record_pool_expense", { tripId, title: "ที่พัก", amountSatang: 1_000_000, spentOn: "2026-12-03", categoryId: "stay", chargedTo: "all" });
    at("2027-04-10T03:00:00.000Z");
    expect(dataOf(await run(ton(), "start_settlement", { tripId }))).toEqual({ alreadyStarted: false });
    expect(row("settlements", tripId)).toBeDefined();

    const view = dataOf(await callTool(TOOLS, "get_settlement", { tripId }, { ctx: guy(), grantId: randomUUID(), scopes: BOTH, app: CLAUDE }));
    const mine = (view.transfers as Array<{ transferId: string; status: string; from: { kind: string; isMe?: boolean } }>).find((t) => t.from.isMe && t.status === "todo")!;
    dataOf(await run(guy(), "mark_transfer_sent", { tripId, transferId: mine.transferId, version: view.version }));
    expect(fake.tables("settlement_sent")).toHaveLength(1);
  });

  it("reject_slip: the Money holder rejects a waiting Slip with a reason", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0300") });
    const slipId = slipRow().$id;
    expect(await run(guy(), "reject_slip", { tripId, slipId, reason: "ยอดไม่ตรง" })).toEqual({ kind: "tool_error", code: "forbidden" });
    dataOf(await run(prae(), "reject_slip", { tripId, slipId, reason: "ยอดไม่ตรง" }));
    expect(slipRow()).toMatchObject({ status: "rejected", rejectReason: "ยอดไม่ตรง" });
  });
});

describe("confirm_slip: only when the Slip check proves the receiver and the amount", () => {
  async function waitingSlip() {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0400") });
    return { tripId, slipId: slipRow().$id };
  }
  const proving = (proof: SlipProof | null) => new Map([["confirm_slip", confirmSlipTool(async () => proof)]]);
  const unproven = { kind: "tool_error", code: "invalid_input", issues: [{ path: "slipId", code: "slip_check_unproven" }] };
  const confirmedPayments = () => fake.tables("payments").filter((p) => p.status === "confirmed");

  it("today's in-app check proves neither (ADR 0001): every Slip is refused, and it stays waiting", async () => {
    const { tripId, slipId } = await waitingSlip();
    expect(await run(prae(), "confirm_slip", { tripId, slipId })).toEqual(unproven);
    expect(slipRow().status).toBe("waiting");
    expect(confirmedPayments()).toEqual([]);
  });

  it("takes no amount from Claude", async () => {
    const { tripId, slipId } = await waitingSlip();
    expect(await run(prae(), "confirm_slip", { tripId, slipId, amountSatang: 1 })).toMatchObject({ code: "invalid_input", issues: [{ code: "unrecognized_keys" }] });
  });

  it("receiver proven, amount not: refused", async () => {
    const { tripId, slipId } = await waitingSlip();
    expect(await run(prae(), "confirm_slip", { tripId, slipId }, BOTH, proving({ receiverIsPoolWallet: true, amountSatang: null }))).toEqual(unproven);
    expect(confirmedPayments()).toEqual([]);
  });

  it("amount proven, receiver not the Pool wallet: refused", async () => {
    const { tripId, slipId } = await waitingSlip();
    expect(await run(prae(), "confirm_slip", { tripId, slipId }, BOTH, proving({ receiverIsPoolWallet: false, amountSatang: 1_000_000 }))).toEqual(unproven);
    expect(confirmedPayments()).toEqual([]);
  });

  it("both proven: confirmSlip runs with the proven amount, still only for the Money holder", async () => {
    const { tripId, slipId } = await waitingSlip();
    const tools = proving({ receiverIsPoolWallet: true, amountSatang: 400_050 });
    expect(await run(guy(), "confirm_slip", { tripId, slipId }, BOTH, tools)).toEqual({ kind: "tool_error", code: "forbidden" });
    expect(dataOf(await run(prae(), "confirm_slip", { tripId, slipId }, BOTH, tools))).toMatchObject({ amountSatang: 400_050 });
    expect(slipRow().status).toBe("confirmed");
    expect(confirmedPayments()).toEqual([expect.objectContaining({ memberId: memberIdOf("กาย"), amountSatang: 400_050 })]);
  });
});

describe("Change history marked with the connected app's host (security 19, SUC-90)", () => {
  it("every Change history row a write tool writes carries the app's host; the app's rows don't", async () => {
    const { tripId, collectionId } = await setup();
    const appRows = fake.tables("change_history").length;
    expect(appRows).toBeGreaterThan(0);

    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("มิ้นท์"), amount: "100", receivedDate: "2026-12-03", method: "cash" });
    const afterApp = fake.tables("change_history").length;
    const mintId = memberIdOf("มิ้นท์");
    const ok = async (ctx: MutationContext, name: string, args: Record<string, unknown>) => dataOf(await run(ctx, name, args));

    const { collectionId: c2 } = (await ok(prae(), "create_collection", { tripId, amountSatang: 50_000, dueDate: "2027-02-01" })) as { collectionId: string };
    await ok(prae(), "update_collection", { tripId, collectionId: c2, name: "ค่ารถ", dueDate: "2027-02-02" });
    await ok(prae(), "delete_collection", { tripId, collectionId: c2 });
    const expense = { title: "ราเมน", amountSatang: 10_000, spentOn: "2026-12-03", categoryId: "food", chargedTo: "all" };
    const { expenseId } = (await ok(prae(), "record_pool_expense", { tripId, ...expense })) as { expenseId: string };
    const { version } = await ok(prae(), "get_pool_expense", { tripId, expenseId });
    await ok(prae(), "update_pool_expense", { tripId, expenseId, version, ...expense, amountSatang: 20_000, note: null });
    await ok(prae(), "delete_pool_expense", { tripId, expenseId });
    const { sideExpenseId } = (await ok(guy(), "record_side_expense", { tripId, ...expense })) as { sideExpenseId: string };
    await ok(guy(), "update_side_expense", { tripId, sideExpenseId, ...expense, amountSatang: 20_000, note: null });
    await ok(guy(), "delete_side_expense", { tripId, sideExpenseId });
    await ok(ton(), "mark_member_left", { tripId, memberId: mintId });
    await ok(ton(), "bring_back_member", { tripId, memberId: mintId });
    at("2027-04-10T03:00:00.000Z");
    await ok(ton(), "start_settlement", { tripId });

    const viaApp = fake.tables("change_history").slice(afterApp);
    expect(viaApp.length).toBeGreaterThanOrEqual(12);
    expect(viaApp.filter((r) => r.viaHost !== "claude.ai").map((r) => r.action)).toEqual([]);
    expect(fake.tables("change_history").slice(0, afterApp).filter((r) => "viaHost" in r || "via" in r)).toEqual([]);
  });
});

describe("SUC-61's six history actions, written through Claude (security condition)", () => {
  /** Runs one write tool and returns the Change history rows it added. */
  async function written(ctx: MutationContext, name: string, args: Record<string, unknown>) {
    const before = fake.tables("change_history").length;
    dataOf(await run(ctx, name, args));
    return fake.tables("change_history").slice(before).map((r) => ({ action: r.action, viaHost: r.viaHost }));
  }
  const one = (action: string) => [{ action, viaHost: "claude.ai" }];

  it("add_member, remove_member, create_invite_link and turn_off_invite_link each write exactly one row with the app's host", async () => {
    const { tripId } = await setup();
    expect(await written(ton(), "add_member", { tripId, name: "ป๋อง" })).toEqual(one("member_added"));
    expect(await written(ton(), "remove_member", { tripId, memberId: memberIdOf("ป๋อง") })).toEqual(one("member_removed"));
    expect(await written(ton(), "create_invite_link", { tripId })).toEqual(one("invite_link_created"));
    expect(await written(ton(), "turn_off_invite_link", { tripId })).toEqual(one("invite_link_turned_off"));
  });

  it("mark_transfer_sent writes exactly one settlement_transfer_sent row with the app's host", async () => {
    const { tripId } = await setup();
    await run(prae(), "record_pool_expense", { tripId, title: "ที่พัก", amountSatang: 1_000_000, spentOn: "2026-12-03", categoryId: "stay", chargedTo: "all" });
    at("2027-04-10T03:00:00.000Z");
    dataOf(await run(ton(), "start_settlement", { tripId }));
    const view = dataOf(await callTool(TOOLS, "get_settlement", { tripId }, { ctx: guy(), grantId: randomUUID(), scopes: BOTH, app: CLAUDE }));
    const mine = (view.transfers as Array<{ transferId: string; status: string; from: { isMe?: boolean } }>).find((t) => t.from.isMe && t.status === "todo")!;
    expect(await written(guy(), "mark_transfer_sent", { tripId, transferId: mine.transferId, version: view.version })).toEqual(
      one("settlement_transfer_sent"),
    );
  });

  it("reject_slip writes exactly one slip_rejected row with the app's host, and get_change_history keeps it from other Members", async () => {
    const { tripId, collectionId } = await setup();
    await send(guy(), { tripId, collectionId, image: await slipImage("REF0500") });
    expect(await written(prae(), "reject_slip", { tripId, slipId: slipRow().$id, reason: "ยอดไม่ตรง" })).toEqual(one("slip_rejected"));

    const read = async (ctx: MutationContext) =>
      JSON.stringify(dataOf(await callTool(TOOLS, "get_change_history", { tripId }, { ctx, grantId: randomUUID(), scopes: ["trips:read"], app: CLAUDE })));
    expect(await read(guy())).toContain('"kind":"slip"');
    expect(await read(prae())).toContain('"kind":"slip"');
    expect(await read(ton())).not.toContain('"kind":"slip"');
    expect(await read(mint())).not.toContain('"kind":"slip"');
    expect(await read(prae())).not.toContain("ยอดไม่ตรง");
  });
});
