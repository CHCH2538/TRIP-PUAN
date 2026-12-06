import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callTool, type CallerApp } from "@/server/mcp/registry";
import { TOOLS } from "@/server/mcp/tools";
import { signInLineProfile, type AccountUsersApi, type AppwriteAccount } from "@/server/auth/account";
import { fakeLabels, labelsOf } from "@/test/account-labels";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { as, at, fake, GUY, guy, MINT, memberIdOf, mint, prae, resetSlipTrip, send, setup, slipImage, slipRow, ton } from "@/test/slip-trip";
import { accountDeletion, deleteAccount } from "./account-delete";
import { accountLabels, accountRefOf, savedAccountRefsOf } from "./account-ref";
import { saveLocalePref } from "./locale-pref";
import { addNameOnlyMember, joinTrip, removeMember } from "./members";
import type { MutationContext } from "./mutation";
import { recordPayment } from "./payments";
import { getChangeHistoryFor, type ChangeEntry } from "./pool-log";
import { throughAiApp } from "./record-origin";
import { getSettlementFor, markTransferSent, startSettlement, type SettlementView } from "./settlement";
import { rejectSlip } from "./slip-review";

// SUC-54 follow-up to SUC-61: once a person deletes their account, no Change history row names them,
// whichever kind of row it is and whether or not they were removed from the Trip first. Removing a
// Member with an account stamps their rows with a random reference kept as an account label; deleting the
// account finds the rows by it. ต้น created the Trip, แพร holds the money, กาย and มิ้นท์ joined, น้อง is
// name-only (the shared Slip-trip set-up).

/** The app behind the calls here: a known one, as /api/mcp names it from the stored grant. */
const CLAUDE: CallerApp = { unverified: false, limitKey: "https://claude.ai/oauth/mcp-client-metadata" };

const LABEL = "อดีตสมาชิก";
const CONFIRM = { confirm: "ลบบัญชี" };
const NID = "U55555555555555555555555555555555";
const nid = () => as({ userId: NID, name: "นิด" });

beforeEach(() => {
  resetSlipTrip();
  vi.spyOn(accountDeletion, "deleteUser").mockResolvedValue();
});

const history = () => fake.tables("change_history");
const historyText = () => JSON.stringify(history());
const read = async (ctx: MutationContext, tripId: string) => (await getChangeHistoryFor(ctx, tripId))!;
const deleteMyAccount = (ctx: MutationContext) => deleteAccount.execute(signedInJustNow(ctx), CONFIRM);
const tokenOf = () => fake.tables("invites")[0]!.token as string;
/** The account's one reference, from its labels. */
const refOf = (userId: string) => {
  const refs = labelsOf(userId).flatMap((l) => /^hr([0-9a-f]{32})$/.exec(l)?.[1] ?? []);
  expect(refs).toHaveLength(1);
  return refs[0]!;
};

/** The entries whose subject is this Member, as [kind, action, subject's name, actor's name]. */
function about(view: { changes: ChangeEntry[] }, memberId: string) {
  return view.changes
    .filter((c) => "member" in c.subject && c.subject.member.memberId === memberId)
    .map((c) => [c.subject.kind, c.action, (c.subject as { member: { displayName: string } }).member.displayName, c.actor.displayName]);
}

/** มิ้นท์'s Slip, rejected by แพร; then ต้น removes her. */
async function mintRemoved() {
  const ids = await setup();
  await send(mint(), { ...ids, image: await slipImage("REF5401") });
  await rejectSlip.execute(prae(), { tripId: ids.tripId, slipId: slipRow().$id, reason: "ไม่ชัด" });
  const mintId = memberIdOf("มิ้นท์");
  await removeMember.execute(ton(), { tripId: ids.tripId, memberId: mintId });
  return { ...ids, mintId };
}

describe("a Member removed from the Trip, then deleting their account", () => {
  it("member_joined, slip_rejected and member_removed show the former-member label, and no row keeps the name", async () => {
    const { tripId, mintId } = await mintRemoved();
    expect(historyText()).toContain("มิ้นท์"); // kept while the account lives (SUC-61)
    expect(about(await read(prae(), tripId), mintId)).toEqual([
      ["member", "delete", "มิ้นท์", "ต้น"],
      ["slip", "edit", "มิ้นท์", "แพร"],
      ["memberJoined", "create", "มิ้นท์", "มิ้นท์ (ออกจากทริปแล้ว)"],
    ]);

    await deleteMyAccount(mint());

    const view = await read(prae(), tripId);
    expect(about(view, mintId)).toEqual([
      ["member", "delete", LABEL, "ต้น"],
      ["slip", "edit", LABEL, "แพร"],
      ["memberJoined", "create", LABEL, LABEL],
    ]);
    expect(JSON.stringify(view)).not.toContain("มิ้นท์");
    expect(historyText()).not.toContain("มิ้นท์");
    expect(historyText()).not.toContain(MINT);
    // The reference is gone with the name: nothing links her rows any more.
    expect(history().some((r) => r.accountRef)).toBe(false);
  });

  it("leaves everyone else's rows as they were, a removed Member's too", async () => {
    const { tripId } = await mintRemoved();
    const guyId = memberIdOf("กาย");
    await removeMember.execute(ton(), { tripId, memberId: guyId });

    await deleteMyAccount(mint());

    expect(about(await read(prae(), tripId), guyId)).toEqual([
      ["member", "delete", "กาย", "ต้น"],
      ["memberJoined", "create", "กาย", "กาย (ออกจากทริปแล้ว)"],
    ]);
    expect(history().filter((r) => r.memberName === "ต้น").length).toBeGreaterThan(3);
    expect(history().filter((r) => r.memberName === "แพร").length).toBeGreaterThan(1);
  });

  it("removed through Claude's remove_member tool: the rows carry the reference beside the app's host, and lose the name the same way", async () => {
    const { tripId } = await setup();
    const mintId = memberIdOf("มิ้นท์");
    const grantId = randomUUID();
    const ctx = { ...ton(), db: throughAiApp(fake.db, { host: "claude.ai", grantId }) };
    const outcome = await callTool(TOOLS, "remove_member", { tripId, memberId: mintId }, { ctx, grantId, scopes: ["trips:read", "trips:members"], app: CLAUDE });
    expect(outcome.kind).toBe("ok");
    const ref = refOf(MINT);
    expect(history().find((r) => r.action === "member_removed")).toEqual(expect.objectContaining({ viaHost: "claude.ai", accountRef: ref }));
    expect(history().find((r) => r.action === "member_joined" && r.memberId === mintId)).toEqual(expect.objectContaining({ accountRef: ref }));

    await deleteMyAccount(mint());

    expect(about(await read(prae(), tripId), mintId)).toEqual([
      ["member", "delete", LABEL, "ต้น"],
      ["memberJoined", "create", LABEL, LABEL],
    ]);
    expect(history().find((r) => r.action === "member_removed")).toEqual(expect.objectContaining({ viaHost: "claude.ai", accountRef: null }));
    expect(historyText()).not.toContain("มิ้นท์");
  });

  it("a claimed Name-only Member is theirs: member_added, member_joined and member_removed lose the name too", async () => {
    const { tripId } = await setup();
    const nongId = memberIdOf("น้อง");
    await joinTrip.execute(nid(), { token: tokenOf(), claimMemberId: nongId });
    await removeMember.execute(ton(), { tripId, memberId: nongId });

    await deleteMyAccount(nid());

    const view = await read(ton(), tripId);
    expect(about(view, nongId)).toEqual([
      ["member", "delete", LABEL, "ต้น"],
      ["memberJoined", "create", LABEL, LABEL],
      ["member", "create", LABEL, "ต้น"],
    ]);
    expect(JSON.stringify(view)).not.toContain("น้อง");
    expect(historyText()).not.toContain("น้อง");
  });

  it("a row they made about a receiving account loses its masked number with the name, as account delete does in place", async () => {
    const { tripId } = await setup();
    const mintId = memberIdOf("มิ้นท์");
    // As if มิ้นท์ had held the money for a while before แพร.
    history().push({ $id: "pp-mint", $createdAt: "2026-12-01T04:00:00.000Z", tripId, memberId: mintId, memberName: "มิ้นท์", action: "promptpay_set", targetId: tripId, fields: '[{"field":"promptPayId","after":"xxx-xxx-1234"}]', reason: null });
    await removeMember.execute(ton(), { tripId, memberId: mintId });

    await deleteMyAccount(mint());

    expect(history().find((r) => r.$id === "pp-mint")).toEqual(expect.objectContaining({ memberName: "⟨former member⟩", fields: null, accountRef: null }));
  });

  it("with the account deleted before it ever had a reference: nothing to find, and the delete still finishes", async () => {
    await setup();
    await deleteMyAccount(guy());
    expect(fakeLabels.get(GUY)).toBeUndefined();
  });

  it("a second reference, from two first removals at the same moment, is scrubbed too", async () => {
    const { tripId } = await mintRemoved();
    const stray = "0".repeat(32);
    history().find((r) => r.action === "member_joined" && r.memberName === "มิ้นท์")!.accountRef = stray;
    fakeLabels.set(MINT, [...labelsOf(MINT), `hr${stray}`]);

    await deleteMyAccount(mint());

    expect(historyText()).not.toContain("มิ้นท์");
    expect(tripId).toBeTruthy();
  });
});

describe("a Member still in the Trip, deleting their account", () => {
  it("settlement_transfer_sent, payment_recorded, slip_rejected and member_joined show the former-member label", async () => {
    const ids = await setup();
    const { tripId, collectionId } = ids;
    const guyId = memberIdOf("กาย");
    await send(guy(), { ...ids, image: await slipImage("REF5402") });
    await rejectSlip.execute(prae(), { tripId, slipId: slipRow().$id, reason: "ไม่ชัด" });
    await recordPayment.execute(prae(), { tripId, collectionId, memberId: guyId, amount: "10,000", receivedDate: "2026-12-03", method: "cash" });
    at("2027-04-08T03:00:00.000Z");
    await startSettlement.execute(ton(), { tripId });
    const settlement = (await getSettlementFor(prae(), tripId)) as SettlementView;
    const transfer = settlement.transfers.find((t) => (t.to as { displayName?: string }).displayName === "กาย")!;
    await markTransferSent.execute(prae(), { tripId, transferId: transfer.transferId, version: settlement.version });

    await deleteMyAccount(guy());

    const view = await read(prae(), tripId);
    expect(about(view, guyId)).toEqual([
      ["settlementTransfer", "create", LABEL, "แพร"],
      ["collectionPayment", "create", LABEL, "แพร"],
      ["slip", "edit", LABEL, "แพร"],
      ["memberJoined", "create", LABEL, LABEL],
    ]);
    expect(JSON.stringify(view)).not.toContain("กาย");
    expect(historyText()).not.toContain("กาย");
  });
});

describe("a Name-only Member (no account)", () => {
  it("keeps their typed name in member_added and member_removed, with no reference and no account read", async () => {
    const { tripId } = await setup();
    await addNameOnlyMember.execute(ton(), { tripId, name: "ปู" });
    const puId = memberIdOf("ปู");
    const labelsRead = vi.spyOn(accountLabels, "get");
    await removeMember.execute(ton(), { tripId, memberId: puId });
    expect(labelsRead).not.toHaveBeenCalled();
    expect(history().filter((r) => r.targetId === puId).every((r) => !r.accountRef)).toBe(true);
    await removeMember.execute(ton(), { tripId, memberId: memberIdOf("มิ้นท์") });

    await deleteMyAccount(mint());

    expect(about(await read(prae(), tripId), puId)).toEqual([
      ["member", "delete", "ปู", "ต้น"],
      ["member", "create", "ปู", "ต้น"],
    ]);
  });
});

describe("the account reference (an account label only the server can set)", () => {
  it("is random, made on first need as `hr` and 32 hex characters, beside every other label; never the user ID", async () => {
    fakeLabels.set(MINT, ["line", "beta"]);
    const ref = await accountRefOf(MINT);
    expect(ref).toMatch(/^[0-9a-f]{32}$/);
    expect(labelsOf(MINT)).toEqual(["line", "beta", `hr${ref}`]);
    expect(`hr${ref}`.length).toBeLessThanOrEqual(36); // Appwrite's longest label
    expect(await accountRefOf(MINT)).toBe(ref);
    expect(labelsOf(MINT)).toHaveLength(3);
    expect(await accountRefOf(GUY)).not.toBe(ref);
    expect(ref).not.toContain(MINT.slice(1).toLowerCase());
  });

  it("checks the shape on every read: anything else in the labels is not a reference", async () => {
    fakeLabels.set(MINT, ["line", "hr", `hr${"a".repeat(31)}`, `hr${"A".repeat(32)}`, `hr${"g".repeat(32)}`, `xhr${"a".repeat(32)}`]);
    expect(await savedAccountRefsOf(MINT)).toEqual([]);
    const ref = await accountRefOf(MINT);
    expect(await savedAccountRefsOf(MINT)).toEqual([ref]);
  });

  it("is none for an account that no longer exists", async () => {
    vi.spyOn(accountLabels, "get").mockRejectedValue(Object.assign(new Error("gone"), { code: 404 }));
    expect(await accountRefOf(MINT)).toBeNull();
    expect(await savedAccountRefsOf(MINT)).toEqual([]);
  });

  it("survives a sign-in and a language save racing the removal: those rewrite prefs, never labels", async () => {
    const prefs = new Map<string, Record<string, unknown>>([[MINT, { linePictureUrl: "https://example.test/old.jpg", locale: "th" }]]);
    let ref: string | null = null;
    // A sign-in reads the account, the removal makes the reference, then the sign-in writes the prefs it read.
    const users: AccountUsersApi = {
      get: async ({ userId }) => {
        const read: AppwriteAccount = { $id: userId, name: "มิ้นท์", prefs: { ...prefs.get(userId) }, labels: [...labelsOf(userId)], email: "", phone: "", passwordUpdate: "" };
        ref ??= await accountRefOf(userId);
        return read;
      },
      create: async () => {
        throw new Error("exists");
      },
      updateLabels: async () => {
        throw new Error("sign-in must not set labels on an account that exists");
      },
      updateName: async () => ({}),
      updatePrefs: async ({ userId, prefs: next }) => void prefs.set(userId, next),
      createSession: async () => ({ $id: "s", secret: "secret", expire: "2027-01-01T00:00:00.000+00:00" }),
    };
    await signInLineProfile({ lineUserId: MINT, displayName: "มิ้นท์", pictureUrl: "https://example.test/new.jpg" }, users);
    expect(prefs.get(MINT)!.linePictureUrl).toBe("https://example.test/new.jpg");
    expect(await savedAccountRefsOf(MINT)).toEqual([ref]);

    // The language save, the same way: it read the prefs before the reference was made.
    const stale = { ...prefs.get(MINT) };
    await accountRefOf(MINT);
    await saveLocalePref({ getPrefs: async () => stale, updatePrefs: async ({ prefs: next }) => void prefs.set(MINT, next) }, "en");
    expect(await savedAccountRefsOf(MINT)).toEqual([ref]);
  });

  it("refuses the removal when the label can't be read or written, so no row is left nothing can find", async () => {
    const { tripId } = await setup();
    const mintId = memberIdOf("มิ้นท์");
    const failure = Object.assign(new Error("boom"), { code: 500 });
    vi.spyOn(accountLabels, "get").mockRejectedValueOnce(failure);
    await expect(removeMember.execute(ton(), { tripId, memberId: mintId })).rejects.toThrow("boom");
    vi.spyOn(accountLabels, "set").mockRejectedValueOnce(failure);
    await expect(removeMember.execute(ton(), { tripId, memberId: mintId })).rejects.toThrow("boom");
    // Written but not there when read back.
    vi.spyOn(accountLabels, "set").mockResolvedValueOnce();
    await expect(removeMember.execute(ton(), { tripId, memberId: mintId })).rejects.toThrow("not saved");
    expect(fake.tables("members").some((m) => m.$id === mintId)).toBe(true);
    expect(history().some((r) => r.action === "member_removed")).toBe(false);
  });

  it("is on the removed Member's rows, never their user ID, and never read out: not by S08, not by Claude", async () => {
    const { tripId } = await mintRemoved();
    const ref = refOf(MINT);
    expect(history().filter((r) => r.accountRef === ref).map((r) => r.action).toSorted()).toEqual(["member_joined", "member_removed"]);
    expect(historyText()).not.toContain(MINT);

    for (const ctx of [prae(), ton(), guy()]) {
      const page = JSON.stringify(await read(ctx, tripId));
      const outcome = await callTool(TOOLS, "get_change_history", { tripId }, { ctx, grantId: randomUUID(), scopes: ["trips:read"], app: CLAUDE });
      if (outcome.kind !== "ok") throw new Error(outcome.kind);
      const claude = JSON.stringify(outcome.data);
      for (const text of [page, claude]) {
        expect(text).toContain("มิ้นท์");
        expect(text).not.toContain(ref);
        expect(text).not.toContain("accountRef");
      }
    }
  });
});

