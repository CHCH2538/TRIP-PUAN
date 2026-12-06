import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTablesDb } from "@/test/fake-tables-db";
import { signedInJustNow } from "@/test/fresh-sign-in";
import { recordAdvance } from "./advances";
import { addNameOnlyMember, joinTrip } from "./members";
import type { MutationContext } from "./mutation";
import { acceptMoneyHolder, proposeMoneyHolder } from "./pool-wallets";
import { archiveTrip } from "./trip-lifecycle";
import { getTripTabBadgesFor } from "./trip-tab-badges";
import { createTrip } from "./trips";

const TON = "U0123456789abcdef0123456789abcdef";
const PRAE = "Ufedcba9876543210fedcba9876543210";
const GUY = "U11111111111111111111111111111111";

let fake = fakeTablesDb();
const as = (actor: MutationContext["actor"]): MutationContext => ({ actor, db: fake.db });
const ton = () => as({ userId: TON, name: "ต้น" });
const prae = () => as({ userId: PRAE, name: "แพร" });
const guy = () => as({ userId: GUY, name: "กาย" });
const memberIdOf = (name: string) => fake.tables("members").find((m) => m.name === name)!.$id;

/** ต้น's Trip with แพร and กาย in it, and a Name-only Member "จูน". */
async function trip() {
  const { tripId } = await createTrip.execute(ton(), {
    details: { name: "ญี่ปุ่น", destination: "Tokyo", startDate: "2027-04-03", endDate: "2027-04-07" },
    look: { code: "HND", theme: { kind: "preset", id: "tomato" }, sticker: "tokyo_tower" },
    promptPayId: "0812345678",
  });
  const token = fake.tables("invites")[0]!.token as string;
  await joinTrip.execute(prae(), { token });
  await joinTrip.execute(guy(), { token });
  await addNameOnlyMember.execute(ton(), { tripId, name: "จูน" });
  return tripId;
}

/** Two claims on Name-only Members, waiting for ต้น's OK. */
function addClaims(tripId: string) {
  for (const [i, name] of ["มด", "ปลา"].entries()) {
    fake.tables("claims").push({ $id: `c${i}`, tripId, memberId: `m${i}`, userId: `U${i}`, name, status: "pending" });
  }
}

afterEach(() => vi.useRealTimers());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T03:00:00Z"));
  fake = fakeTablesDb();
});

describe("getTripTabBadgesFor", () => {
  it("counts a creator's waiting claims for สมาชิก when asked to", async () => {
    const tripId = await trip();
    addClaims(tripId);
    expect(await getTripTabBadgesFor(ton(), tripId, { claims: true })).toEqual({ mine: 0, members: 2 });
  });

  it("leaves the claims out unless asked to, and for anyone but the Trip creator", async () => {
    const tripId = await trip();
    addClaims(tripId);
    expect(await getTripTabBadgesFor(ton(), tripId)).toEqual({ mine: 0, members: 0 });
    expect(await getTripTabBadgesFor(prae(), tripId, { claims: true })).toEqual({ mine: 0, members: 0 });
  });

  it("counts 1 for the Member asked to become Money holder, and for no one else", async () => {
    const tripId = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    expect(await getTripTabBadgesFor(prae(), tripId)).toEqual({ mine: 0, members: 1 });
    expect(await getTripTabBadgesFor(guy(), tripId)).toEqual({ mine: 0, members: 0 });
    expect(await getTripTabBadgesFor(ton(), tripId)).toEqual({ mine: 0, members: 0 });
  });

  it("counts the Slips and Advances the viewer can decide for ของฉัน, when asked to", async () => {
    const tripId = await trip();
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await acceptMoneyHolder.execute(signedInJustNow(prae()), { tripId, promptPayId: "0898765432" });
    const spend = { spentOn: "2027-01-01", note: "", chargedTo: "all" };
    await recordAdvance.execute(guy(), { tripId, title: "ค่าแท็กซี่", amount: "500", categoryId: "transport", ...spend });
    expect(await getTripTabBadgesFor(prae(), tripId, { mine: true })).toEqual({ mine: 1, members: 0 });
    expect(await getTripTabBadgesFor(prae(), tripId)).toEqual({ mine: 0, members: 0 });
    // The Advance is guy's own: it isn't his to decide.
    expect(await getTripTabBadgesFor(guy(), tripId, { mine: true })).toEqual({ mine: 0, members: 0 });
  });

  it("gives 0 to a Left member", async () => {
    const tripId = await trip();
    addClaims(tripId);
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    fake.tables("members").find((m) => m.name === "แพร")!.leftAt = "2027-01-02T00:00:00.000Z";
    expect(await getTripTabBadgesFor(prae(), tripId, { mine: true, claims: true })).toEqual({ mine: 0, members: 0 });
  });

  it("gives 0 on a Closed Trip", async () => {
    const tripId = await trip();
    addClaims(tripId);
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    fake.tables("trips")[0]!.closedAt = "2027-04-20T18:30:00.000Z";
    expect(await getTripTabBadgesFor(ton(), tripId, { mine: true, claims: true })).toEqual({ mine: 0, members: 0 });
    expect(await getTripTabBadgesFor(prae(), tripId, { mine: true, claims: true })).toEqual({ mine: 0, members: 0 });
  });

  it("gives 0 on an archived Trip", async () => {
    const tripId = await trip();
    addClaims(tripId);
    await proposeMoneyHolder.execute(ton(), { tripId, memberId: memberIdOf("แพร") });
    await archiveTrip.execute(ton(), { tripId });
    expect(await getTripTabBadgesFor(ton(), tripId, { mine: true, claims: true })).toEqual({ mine: 0, members: 0 });
    expect(await getTripTabBadgesFor(prae(), tripId, { mine: true, claims: true })).toEqual({ mine: 0, members: 0 });
  });

  it("gives 0 to someone who isn't a Member, or with no one signed in", async () => {
    const tripId = await trip();
    expect(await getTripTabBadgesFor(as({ userId: "U22222222222222222222222222222222", name: "x" }), tripId, { claims: true })).toEqual({ mine: 0, members: 0 });
    expect(await getTripTabBadgesFor(as(null), tripId)).toEqual({ mine: 0, members: 0 });
  });
});
