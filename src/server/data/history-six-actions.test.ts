import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callTool, type CallerApp } from "@/server/mcp/registry";
import { TOOLS } from "@/server/mcp/tools";
import { as, at, fake, guy, memberIdOf, mint, prae, resetSlipTrip, send, setup, slipImage, slipRow, stranger, ton } from "@/test/slip-trip";
import { createInviteLink, turnOffInviteLink } from "./invites";
import { addNameOnlyMember, moneyRecords, removeMember } from "./members";
import { ForbiddenError, type MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { getChangeHistoryFor } from "./pool-log";
import { SCHEMA } from "./schema";
import { getSettlementFor, markTransferSent, startSettlement, type SettlementView } from "./settlement";
import { rejectSlip } from "./slip-review";
import { slipImageSrc } from "./slips";

// SUC-61: six actions that wrote no Change history row now write one, in the same transaction as the
// change, from the app path. ต้น created the Trip, แพร holds the money (PromptPay 0898765432; ต้น's was
// 0812345678), กาย and มิ้นท์ joined, น้อง is name-only (the shared Slip-trip set-up).

beforeEach(() => {
  resetSlipTrip();
  vi.restoreAllMocks();
});

/** The app behind the calls here: a known one, as /api/mcp names it from the stored grant. */
const CLAUDE: CallerApp = { unverified: false, limitKey: "https://claude.ai/oauth/mcp-client-metadata" };

const PROMPTPAY_IDS = ["0812345678", "0898765432"];

/** The rows written after `from` rows were already there. */
const history = () => fake.tables("change_history");
const since = (from: number) => history().slice(from);

/** Makes every Change history write fail, as a database error would: the change must roll back with it. */
function failHistoryWrites() {
  const db = fake.db as unknown as { createRow: (params: { tableId: string }) => Promise<unknown> };
  const createRow = db.createRow.bind(db);
  vi.spyOn(db, "createRow").mockImplementation(async (params) => {
    if (params.tableId === "change_history") throw Object.assign(new Error("boom"), { code: 500 });
    return createRow(params);
  });
}

/** No secret, no PromptPay ID, no Slip image or file ID in a row: what security checks for. */
function expectNoSecrets(row: object, secrets: readonly string[]) {
  const json = JSON.stringify(row);
  for (const secret of [...PROMPTPAY_IDS, ...secrets]) expect(json).not.toContain(secret);
  expect(json).not.toContain("fileId");
  expect(json).not.toContain("/image");
  expect(json).not.toMatch(/token|https?:/i);
}

describe("the change_history action list", () => {
  it("has SUC-61's seven actions after every older one (additive only: 31 before)", () => {
    const column = SCHEMA.find((t) => t.id === "change_history")!.columns.find((c) => c.key === "action")!;
    const elements = column.type === "enum" ? column.elements : [];
    // SUC-62 added two after them, then SUC-82 two more, then SUC-79 three more, then SUC-89 two more,
    // then SUC-86 one, then SUC-84 three and its take-back one, then SUC-85 eight.
    expect(elements).toHaveLength(60);
    expect(elements.slice(40, 42)).toEqual(["settlement_transfer_received_on_behalf", "settlement_transfer_sent_undone"]);
    expect(elements.slice(0, 2)).toEqual(["collection_created", "collection_updated"]);
    expect(elements.slice(31, 38)).toEqual([
      "member_added",
      "member_removed",
      "invite_link_created",
      "invite_link_turned_off",
      "slip_rejected",
      "settlement_transfer_sent",
      "member_joined",
    ]);
  });
});

describe("addNameOnlyMember", () => {
  it("writes one member_added row: who added whom", async () => {
    const { tripId } = await setup();
    const from = history().length;
    await addNameOnlyMember.execute(ton(), { tripId, name: "ปู" });
    expect(since(from)).toEqual([
      expect.objectContaining({ tripId, action: "member_added", memberId: memberIdOf("ต้น"), memberName: "ต้น", targetId: memberIdOf("ปู"), fields: null }),
    ]);
    expectNoSecrets(since(from)[0]!, []);
  });

  it("writes none when refused, and adds no Member when the row can't be written", async () => {
    const { tripId } = await setup();
    const from = history().length;
    await expect(addNameOnlyMember.execute(prae(), { tripId, name: "ปู" })).rejects.toBeInstanceOf(ForbiddenError);
    failHistoryWrites();
    await expect(addNameOnlyMember.execute(ton(), { tripId, name: "ปู" })).rejects.toThrow("boom");
    expect(since(from)).toEqual([]);
    expect(fake.tables("members").some((m) => m.name === "ปู")).toBe(false);
    expect(fake.openTransactions()).toBe(0);
  });
});

describe("removeMember", () => {
  it("writes one member_removed row that keeps the removed Member's name", async () => {
    const { tripId } = await setup();
    const mintId = memberIdOf("มิ้นท์");
    const from = history().length;
    await removeMember.execute(ton(), { tripId, memberId: mintId });
    const rows = since(from);
    expect(rows).toEqual([expect.objectContaining({ tripId, action: "member_removed", memberId: memberIdOf("ต้น"), targetId: mintId })]);
    expect(JSON.parse(rows[0]!.fields as string)).toEqual([{ field: "memberName", before: "มิ้นท์" }]);
    expectNoSecrets(rows[0]!, []);
  });

  it("writes none when refused, and removes nobody when the row can't be written", async () => {
    const { tripId } = await setup();
    const mintId = memberIdOf("มิ้นท์");
    const from = history().length;
    await expect(removeMember.execute(prae(), { tripId, memberId: mintId })).rejects.toBeInstanceOf(ForbiddenError);
    vi.spyOn(moneyRecords, "hasMoneyRecorded").mockResolvedValueOnce(true);
    await expect(removeMember.execute(ton(), { tripId, memberId: mintId })).rejects.toBeInstanceOf(ForbiddenError);
    failHistoryWrites();
    await expect(removeMember.execute(ton(), { tripId, memberId: mintId })).rejects.toThrow("boom");
    expect(since(from)).toEqual([]);
    expect(fake.tables("members").some((m) => m.$id === mintId)).toBe(true);
  });
});

describe("Invite links", () => {
  const tokenOf = (tripId: string) => fake.tables("invites").find((i) => i.tripId === tripId)!.token as string | null;

  it("making a new link writes one invite_link_created row, with neither the old token nor the new one", async () => {
    const { tripId } = await setup();
    const old = tokenOf(tripId)!;
    const from = history().length;
    await createInviteLink.execute(ton(), { tripId });
    const fresh = tokenOf(tripId)!;
    expect(fresh).not.toBe(old);
    const rows = since(from);
    expect(rows).toEqual([expect.objectContaining({ tripId, action: "invite_link_created", memberId: memberIdOf("ต้น"), targetId: tripId, fields: null })]);
    expectNoSecrets(rows[0]!, [old, fresh]);
  });

  it("turning it off writes one invite_link_turned_off row, without the token", async () => {
    const { tripId } = await setup();
    const old = tokenOf(tripId)!;
    const from = history().length;
    await turnOffInviteLink.execute(ton(), { tripId });
    expect(tokenOf(tripId)).toBeNull();
    const rows = since(from);
    expect(rows).toEqual([expect.objectContaining({ tripId, action: "invite_link_turned_off", memberId: memberIdOf("ต้น"), targetId: tripId, fields: null })]);
    expectNoSecrets(rows[0]!, [old]);
    // Off already: nothing changed, so nothing to record.
    await turnOffInviteLink.execute(ton(), { tripId });
    expect(since(from)).toHaveLength(1);
  });

  it("writes none when refused, and keeps the link as it was when the row can't be written", async () => {
    const { tripId } = await setup();
    const old = tokenOf(tripId)!;
    const from = history().length;
    for (const ctx of [prae(), stranger(), as(null)]) {
      await expect(createInviteLink.execute(ctx, { tripId })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(turnOffInviteLink.execute(ctx, { tripId })).rejects.toBeInstanceOf(ForbiddenError);
    }
    failHistoryWrites();
    await expect(createInviteLink.execute(ton(), { tripId })).rejects.toThrow("boom");
    await expect(turnOffInviteLink.execute(ton(), { tripId })).rejects.toThrow("boom");
    expect(since(from)).toEqual([]);
    expect(tokenOf(tripId)).toBe(old);
  });
});

describe("who sees a rejected Slip in the Change history (PM, option b)", () => {
  /** กาย's Slip, rejected by แพร (the Money holder). */
  async function rejected() {
    const ids = await setup();
    await send(guy(), { ...ids, image: await slipImage("REF6102") });
    await rejectSlip.execute(prae(), { tripId: ids.tripId, slipId: slipRow().$id, reason: "ไม่ชัด" });
    return ids;
  }
  const sees = async (ctx: MutationContext, tripId: string) => (await getChangeHistoryFor(ctx, tripId))!.changes.some((c) => c.subject.kind === "slip");

  it("shows it to the sender and the Money holder, and to nobody else: no gap, no placeholder", async () => {
    const { tripId } = await rejected();
    expect(await sees(guy(), tripId)).toBe(true);
    expect(await sees(prae(), tripId)).toBe(true);
    expect(await sees(ton(), tripId)).toBe(false);
    expect(await sees(mint(), tripId)).toBe(false);
    // The other Members' history is the same as if it never happened.
    const others = (await getChangeHistoryFor(mint(), tripId))!.changes;
    expect(others.map((c) => c.changeId)).toEqual(
      (await getChangeHistoryFor(prae(), tripId))!.changes.filter((c) => c.subject.kind !== "slip").map((c) => c.changeId),
    );
  });

  it("shows it to whoever rejected it, after they stopped being the Money holder", async () => {
    const { tripId } = await rejected();
    // As if ต้น had held the money and rejected it before แพร took over.
    fake.tables("change_history").find((r) => r.action === "slip_rejected")!.memberId = memberIdOf("ต้น");
    expect(await sees(ton(), tripId)).toBe(true);
    expect(await sees(prae(), tripId)).toBe(true);
    expect(await sees(mint(), tripId)).toBe(false);
  });

  it("never counts it for someone who can't see it: paging and one record's history", async () => {
    const { tripId } = await rejected();
    const all = (await getChangeHistoryFor(mint(), tripId))!;
    const exact = (await getChangeHistoryFor(mint(), tripId, { limit: all.changes.length }))!;
    expect(exact.hasMore).toBe(false);
    expect((await getChangeHistoryFor(prae(), tripId, { limit: all.changes.length }))!.hasMore).toBe(true);
    // Narrowed to กาย (the reject row's subject): only his join, never the reject.
    const narrowed = (await getChangeHistoryFor(mint(), tripId, { record: memberIdOf("กาย") }))!;
    expect(narrowed.record?.kind).toBe("memberJoined");
    expect(narrowed.changes.map((c) => c.subject.kind)).toEqual(["memberJoined"]);
  });

  it("Claude's get_change_history read gets the same filter", async () => {
    const { tripId } = await rejected();
    const read = async (ctx: MutationContext) => {
      const outcome = await callTool(TOOLS, "get_change_history", { tripId }, { ctx, grantId: randomUUID(), scopes: ["trips:read"], app: CLAUDE });
      if (outcome.kind !== "ok") throw new Error(outcome.kind);
      return JSON.stringify(outcome.data);
    };
    expect(await read(guy())).toContain('"kind":"slip"');
    expect(await read(mint())).not.toContain('"kind":"slip"');
  });
});

describe("rejectSlip", () => {
  async function waiting() {
    const ids = await setup();
    await send(guy(), { ...ids, image: await slipImage("REF6100") });
    return { ...ids, slipId: slipRow().$id };
  }

  it("writes one slip_rejected row about the sender, with no reason, Slip ID or image", async () => {
    const { tripId, slipId } = await waiting();
    const from = history().length;
    await rejectSlip.execute(prae(), { tripId, slipId, reason: "ยอดไม่ตรง ส่งใหม่นะ" });
    const rows = since(from);
    // targetId is the sender: a Slip's ID is also its image's file ID, so it never goes in a row.
    expect(rows).toEqual([
      expect.objectContaining({ tripId, action: "slip_rejected", memberId: memberIdOf("แพร"), targetId: memberIdOf("กาย"), fields: null, reason: null }),
    ]);
    expectNoSecrets(rows[0]!, [slipId, slipImageSrc(tripId, slipId), "ยอดไม่ตรง"]);
  });

  it("writes none when refused, and leaves the Slip waiting when the row can't be written", async () => {
    const { tripId, slipId } = await waiting();
    const from = history().length;
    for (const ctx of [ton(), guy(), stranger()]) {
      await expect(rejectSlip.execute(ctx, { tripId, slipId, reason: "ไม่ใช่" })).rejects.toBeInstanceOf(ForbiddenError);
    }
    failHistoryWrites();
    await expect(rejectSlip.execute(prae(), { tripId, slipId, reason: "ไม่ใช่" })).rejects.toThrow("boom");
    expect(since(from)).toEqual([]);
    expect(slipRow()).toEqual(expect.objectContaining({ status: "waiting" }));
    expect(slipRow().rejectReason ?? null).toBeNull();
  });
});

describe("markTransferSent", () => {
  /** กาย paid ฿10,000 and nothing was spent: in the Settlement, แพร hands it back to him. */
  async function started() {
    const { tripId, collectionId } = await setup();
    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "10,000", receivedDate: "2026-12-03", method: "cash" });
    at("2027-04-08T03:00:00.000Z");
    await startSettlement.execute(ton(), { tripId });
    const view = (await getSettlementFor(prae(), tripId)) as SettlementView;
    const transfer = view.transfers.find((t) => (t.to as { displayName?: string }).displayName === "กาย")!;
    return { tripId, input: { tripId, transferId: transfer.transferId, version: view.version } };
  }

  it("writes one settlement_transfer_sent row: who, to whom, how much; a double tap writes no second", async () => {
    const { tripId, input } = await started();
    const from = history().length;
    await markTransferSent.execute(prae(), input);
    await markTransferSent.execute(prae(), input);
    const rows = since(from);
    const sent = fake.tables("settlement_sent")[0]!;
    expect(rows).toEqual([expect.objectContaining({ tripId, action: "settlement_transfer_sent", memberId: memberIdOf("แพร"), targetId: sent.$id })]);
    expect(JSON.parse(rows[0]!.fields as string)).toEqual([{ field: "amountSatang", after: 1_000_000, memberId: memberIdOf("กาย") }]);
    expectNoSecrets(rows[0]!, []);
  });

  it("writes none when refused, and stores no heads-up when the row can't be written", async () => {
    const { input } = await started();
    const from = history().length;
    for (const ctx of [guy(), ton(), stranger()]) await expect(markTransferSent.execute(ctx, input)).rejects.toBeInstanceOf(ForbiddenError);
    failHistoryWrites();
    await expect(markTransferSent.execute(prae(), input)).rejects.toThrow("boom");
    expect(since(from)).toEqual([]);
    expect(fake.tables("settlement_sent")).toEqual([]);
  });
});

describe("S08 reads the new rows", () => {
  it("names who did it and the subject, the removed Member by the name the row kept", async () => {
    const { tripId } = await setup();
    const from = history().length;
    await addNameOnlyMember.execute(ton(), { tripId, name: "ปู" });
    const puId = memberIdOf("ปู");
    await removeMember.execute(ton(), { tripId, memberId: puId });
    await createInviteLink.execute(ton(), { tripId });
    await turnOffInviteLink.execute(ton(), { tripId });
    expect(since(from)).toHaveLength(4);

    const view = (await getChangeHistoryFor(guy(), tripId))!;
    const shown = view.changes.map((c) => ({ actor: c.actor.displayName, action: c.action, subject: c.subject }));
    expect(shown.slice(0, 4)).toEqual([
      { actor: "ต้น", action: "edit", subject: { kind: "inviteLink", recordId: tripId } },
      { actor: "ต้น", action: "create", subject: { kind: "inviteLink", recordId: tripId } },
      { actor: "ต้น", action: "delete", subject: { kind: "member", recordId: puId, member: { memberId: puId, displayName: "ปู", isViewer: false } } },
      { actor: "ต้น", action: "create", subject: { kind: "member", recordId: puId, member: { memberId: puId, displayName: "ปู", isViewer: false } } },
    ]);
    // The set-up's own น้อง shows too, as a Member now.
    expect(view.changes.filter((c) => c.subject.kind === "member").at(-1)).toEqual(
      expect.objectContaining({ action: "create", subject: expect.objectContaining({ kind: "member", member: expect.objectContaining({ displayName: "น้อง" }) }) }),
    );
    for (const change of view.changes.slice(0, 4)) expect(change.fields).toEqual([]);
  });

  it("shows a rejected Slip by its sender and a sent transfer by its receiver and amount", async () => {
    const ids = await setup();
    const { tripId, collectionId } = ids;
    await send(guy(), { ...ids, image: await slipImage("REF6101") });
    await rejectSlip.execute(prae(), { tripId, slipId: slipRow().$id, reason: "ไม่ชัด" });
    await recordPayment.execute(prae(), { tripId, collectionId, memberId: memberIdOf("กาย"), amount: "10,000", receivedDate: "2026-12-03", method: "cash" });
    at("2027-04-08T03:00:00.000Z");
    await startSettlement.execute(ton(), { tripId });
    const settlement = (await getSettlementFor(prae(), tripId)) as SettlementView;
    const transfer = settlement.transfers.find((t) => (t.to as { displayName?: string }).displayName === "กาย")!;
    await markTransferSent.execute(prae(), { tripId, transferId: transfer.transferId, version: settlement.version });

    const view = (await getChangeHistoryFor(guy(), tripId))!;
    const guyRef = { memberId: memberIdOf("กาย"), displayName: "กาย", isViewer: true };
    expect(view.changes.find((c) => c.subject.kind === "settlementTransfer")).toEqual(
      expect.objectContaining({
        actor: expect.objectContaining({ displayName: "แพร" }),
        action: "create",
        subject: { kind: "settlementTransfer", recordId: fake.tables("settlement_sent")[0]!.$id, member: guyRef },
        fields: [{ field: "amount", after: 1_000_000 }],
      }),
    );
    const rejected = view.changes.find((c) => c.subject.kind === "slip")!;
    expect(rejected).toEqual(
      expect.objectContaining({ actor: expect.objectContaining({ displayName: "แพร" }), action: "edit", subject: { kind: "slip", recordId: memberIdOf("กาย"), member: guyRef }, fields: [] }),
    );
    expect(rejected).not.toHaveProperty("reason");
  });
});
