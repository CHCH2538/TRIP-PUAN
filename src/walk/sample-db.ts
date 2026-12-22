import "server-only";
import { ID, type TablesDB } from "node-appwrite";
import { bangkokToday } from "@/domain/trip-phase";
import { fakeTablesDb } from "@/test/fake-tables-db";
import type { MutationContext } from "@/server/data/mutation";

/**
 * THROWAWAY (SUC UI walk, never merge). An in-memory sample database in place of Appwrite, so every real
 * page can be opened with invented Trips. Nothing here reaches any database: src/server/appwrite.ts throws.
 */
export const PEOPLE = {
  ton: { userId: "U0000000000000000000000000000ton1", name: "ต้น" },
  prae: { userId: "U000000000000000000000000000prae1", name: "แพร" },
  guy: { userId: "U0000000000000000000000000000guy1", name: "กาย" },
  mint: { userId: "U000000000000000000000000000mint1", name: "มิ้นท์" },
  alex: { userId: "U000000000000000000000000000alex1", name: "Alexandria Montgomery-Featherstone" },
  nat: { userId: "U0000000000000000000000000000nat1", name: "ณัฐธิดา รุ่งเรืองวัฒนานุกูลชัย" },
  boy: { userId: "U0000000000000000000000000000boy1", name: "บอย" },
  new: { userId: "U0000000000000000000000000000new1", name: "คนใหม่" },
} as const;
export type Who = keyof typeof PEOPLE;

type Store = { fake: ReturnType<typeof fakeTablesDb>; ready: Promise<void>; ids: Record<string, string>; errors: string[] };
const holder = globalThis as unknown as { __walkStore?: Store };

function store(): Store {
  if (!holder.__walkStore) {
    const made: Store = { fake: fakeTablesDb(), ready: Promise.resolve(), ids: {}, errors: [] };
    holder.__walkStore = made;
    made.ready = seed(made).catch((error: unknown) => {
      made.errors.push(`seed: ${String((error as Error)?.stack ?? error).slice(0, 600)}`);
    });
  }
  return holder.__walkStore;
}

/** The database every read and write gets on this branch: waits for the sample rows, then answers. */
export function sampleDb(): TablesDB {
  const s = store();
  return new Proxy({} as TablesDB, {
    get(_target, prop) {
      if (prop === "then") return undefined;
      const method = (s.fake.db as unknown as Record<PropertyKey, unknown>)[prop];
      if (typeof method !== "function") return method;
      return async (...args: unknown[]) => {
        await s.ready;
        return (method as (...a: unknown[]) => unknown)(...args);
      };
    },
  });
}

export async function sampleIds(): Promise<{ ids: Record<string, string>; errors: string[] }> {
  const s = store();
  await s.ready;
  return { ids: s.ids, errors: s.errors };
}

const DAY = 86_400_000;
const day = (n: number) => new Date(Date.parse(`${bangkokToday()}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

async function seed(s: Store): Promise<void> {
  // The same IDs on every server instance, so a link made by one opens on another.
  let n = 0;
  const realUnique = ID.unique;
  (ID as unknown as { unique: () => string }).unique = () => `w${String(++n).padStart(5, "0")}`;
  try {
    await seedRows(s);
  } finally {
    (ID as unknown as { unique: typeof realUnique }).unique = realUnique;
  }
}

async function seedRows(s: Store): Promise<void> {
  const [trips, members, collections, monthly, payments, pool, advances, side, sidePay, settlement, itinerary, lifecycle, wallets, links, personal, closing] = await Promise.all([
    import("@/server/data/trips"),
    import("@/server/data/members"),
    import("@/server/data/collections"),
    import("@/server/data/monthly-collections"),
    import("@/server/data/payments"),
    import("@/server/data/pool-expenses"),
    import("@/server/data/advances"),
    import("@/server/data/side-expenses"),
    import("@/server/data/side-payments"),
    import("@/server/data/settlement"),
    import("@/server/data/itinerary"),
    import("@/server/data/trip-lifecycle"),
    import("@/server/data/pool-wallets"),
    import("@/server/data/group-links"),
    import("@/server/data/account-promptpay"),
    import("@/server/data/close-trip"),
  ]);
  const { db, tables } = s.fake;
  const as = (who: Who): MutationContext => ({ actor: { ...PEOPLE[who], signedInAt: new Date().toISOString() }, db });
  const row = (table: string, id: string) => tables(table).find((r) => r.$id === id)!;
  /** One step: a failure is kept for the walk's report and the rest goes on. */
  const step = async <T>(name: string, run: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await run();
    } catch (error) {
      const issues = (error as { issues?: unknown }).issues;
      s.errors.push(`${name}: ${String((error as Error)?.message ?? error).slice(0, 200)} ${issues ? JSON.stringify(issues) : ""}`);
      return undefined;
    }
  };
  const memberId = (tripId: string, name: string) => tables("members").find((m) => m.tripId === tripId && m.name === name)!.$id;
  const M = (tripId: string, who: Who) => memberId(tripId, PEOPLE[who].name);

  await step("personal ton", () => personal.setMyPersonalAccount.execute(as("ton"), { promptPayId: "0812345678" }));
  await step("personal guy", () => personal.setMyPersonalAccount.execute(as("guy"), { receivingMethod: "bank", bankCode: "004", bankAccountNumber: "1234567890", bankAccountName: "กาย ตัวอย่าง" }));

  const makeTrip = async (key: string, o: { name: string; destination: string; code: string; theme: string; sticker: string; start?: number; end?: number; who?: Who[]; later?: boolean; bank?: boolean }) => {
    const made = await step(`trip ${key}`, () =>
      trips.createTrip.execute(as("ton"), {
        details: { name: o.name, destination: o.destination, startDate: day(o.start ?? 40), endDate: day(o.end ?? 46) },
        look: { code: o.code, theme: { kind: "preset", id: o.theme }, sticker: o.sticker },
        ...(o.later ? { tripAccount: "later" } : o.bank ? { receivingMethod: "bank", bankCode: "014", bankAccountNumber: "9876543210", bankAccountName: "ต้น ตัวอย่าง" } : { promptPayId: "0812345678" }),
      }),
    );
    const tripId = (made as { tripId: string } | undefined)?.tripId;
    if (!tripId) return null;
    s.ids[key] = tripId;
    row("trips", tripId).$createdAt = ago(60 * 24 * 20);
    const invite = tables("invites").find((r) => r.tripId === tripId)!;
    invite.token = `walk${key}`.padEnd(32, "A").slice(0, 32);
    for (const who of o.who ?? []) await step(`join ${key} ${who}`, () => members.joinTrip.execute(as(who), { token: invite.token }));
    return tripId;
  };

  // ---------------------------------------------------------------- before the Trip
  const pre = await makeTrip("pre", { name: "โอซาก้า เกียวโต ใบไม้เปลี่ยนสีกับแก๊งมหาลัย", destination: "Osaka", code: "KIX", theme: "tomato", sticker: "japanese_castle", who: ["prae", "guy", "mint", "alex", "nat"] });
  if (pre) {
    await step("pre name-only", () => members.addNameOnlyMember.execute(as("ton"), { tripId: pre, name: "น้องพลอย" }));
    await step("pre name-only 2", () => members.addNameOnlyMember.execute(as("ton"), { tripId: pre, name: "ลุงสมชาย" }));
    await step("pre propose", () => wallets.proposeMoneyHolder.execute(as("ton"), { tripId: pre, memberId: M(pre, "prae") }));
    await step("pre accept", () => wallets.acceptMoneyHolder.execute(as("prae"), { tripId: pre, promptPayId: "0898765432" }));
    const c1 = await step("pre c1", () => collections.createCollection.execute(as("ton"), { tripId: pre, amount: "10,000", dueDate: day(1), name: "" }));
    const c2 = await step("pre c2", () => collections.createCollection.execute(as("ton"), { tripId: pre, amount: "123,456.75", dueDate: day(12), name: "ค่าตั๋วเครื่องบินไปกลับและที่พักสี่คืนรวมอาหารเช้า", amounts: { [M(pre, "nat")]: "0", [M(pre, "alex")]: "98,765.50" } }));
    const plan = await step("pre plan", () => monthly.createMonthlyCollections.execute(as("ton"), { tripId: pre, name: "ออมรายเดือน", cadence: "monthly", amount: "2,000", dueDate: day(5), untilDate: day(70), target: "" }));
    s.ids.preC1 = c1?.collectionId ?? "";
    s.ids.preC2 = c2?.collectionId ?? "";
    s.ids.prePlan = plan?.collectionIds[0] ?? "";
    const pay = async (who: Who, collectionId: string, amount: string, method = "transfer", note = "") =>
      step(`pre pay ${who}`, () => payments.recordPayment.execute(as("prae"), { tripId: pre, collectionId, memberId: M(pre, who), amount, receivedDate: day(0), method, note }));
    if (c1) {
      const p = await pay("ton", c1.collectionId, "10,000");
      s.ids.prePayment = p?.paymentId ?? "";
      await pay("guy", c1.collectionId, "2,500.50", "cash", "จ่ายสดที่ร้านกาแฟ เหลืออีกนิดหน่อยจะโอนตามให้วันศุกร์");
      await pay("nat", c1.collectionId, "10,000");
      row("collections", c1.collectionId).dueDate = day(-3);
      const slip = (id: string, who: Who, status: string, extra: Record<string, unknown> = {}) =>
        tables("slips").push({ $id: id, $createdAt: ago(300), $sequence: id, tripId: pre, collectionId: c1.collectionId, memberId: M(pre, who), status, qrStatus: "ok", qrKey: null, holderMemberId: M(pre, "prae"), holderChanged: false, sentAt: ago(300), paymentId: null, decidedByMemberId: null, decidedByName: null, decidedAt: null, rejectReason: null, ...extra } as never);
      const waiting = (id: string, who: Who, satang: number) =>
        tables("payments").push({ $id: `${id}p`, $createdAt: ago(300), $sequence: id, tripId: pre, collectionId: c1.collectionId, memberId: M(pre, who), amountSatang: satang, status: "waiting", via: "slip", method: null, receivedDate: day(0), note: null, recordedByMemberId: null, confirmedAt: null, slipId: id, voidedAt: null, voidedByMemberId: null } as never);
      slip("wslip1", "alex", "waiting", { paymentId: "wslip1p" });
      waiting("wslip1", "alex", 1_000_000);
      slip("wslip3", "guy", "waiting", { paymentId: "wslip3p", qrStatus: "unreadable", sentAt: ago(3000) });
      waiting("wslip3", "guy", 749_950);
      slip("wslip2", "mint", "rejected", { decidedByMemberId: M(pre, "prae"), decidedByName: "แพร", decidedAt: ago(100), rejectReason: "ชื่อบัญชีคนรับในสลิปไม่ใช่แพร เช็กว่าโอนถูกบัญชีแล้วส่งสลิปใหม่ได้เลย" });
    }
    await step("pre claim", async () => {
      const uncle = memberId(pre, "ลุงสมชาย");
      tables("claims").push({ $id: "wclaim1", $createdAt: ago(60), $sequence: "c1", tripId: pre, memberId: uncle, userId: PEOPLE.new.userId, name: "Somchai Ruangrungroj" } as never);
      tables("claims").at(-1)!.status = "pending";
    });
    await step("pre group code", () => links.createGroupLinkCode.execute(as("ton"), { tripId: pre }));
    const adv = await step("pre advance", () => advances.recordAdvance.execute(as("ton"), { tripId: pre, title: "มัดจำรถตู้พร้อมคนขับสี่วันในเกียวโต", amount: "12,345.67", spentOn: day(0), categoryId: "transport", note: "", chargedTo: "all" }));
    s.ids.preAdv = adv?.expenseId ?? "";
  }

  // ---------------------------------------------------------------- during the Trip
  const mid = await makeTrip("mid", { name: "เชียงใหม่ 5 วัน", destination: "Chiang Mai", code: "CNX", theme: "forest", sticker: "camping", who: ["prae", "guy", "mint", "alex", "boy"] });
  if (mid) {
    await step("mid name-only", () => members.addNameOnlyMember.execute(as("ton"), { tripId: mid, name: "น้องพลอย" }));
    await step("mid propose", () => wallets.proposeMoneyHolder.execute(as("ton"), { tripId: mid, memberId: M(mid, "prae") }));
    await step("mid accept", () => wallets.acceptMoneyHolder.execute(as("prae"), { tripId: mid, receivingMethod: "bank", bankCode: "014", bankAccountNumber: "9876543210", bankAccountName: "แพร ตัวอย่างบัญชีร่วม" }));
    const c1 = await step("mid c1", () => collections.createCollection.execute(as("ton"), { tripId: mid, amount: "3,000", dueDate: day(1) }));
    s.ids.midC1 = c1?.collectionId ?? "";
    for (const who of ["ton", "prae", "guy", "boy"] as Who[]) {
      if (c1) await step(`mid pay ${who}`, () => payments.recordPayment.execute(as("prae"), { tripId: mid, collectionId: c1.collectionId, memberId: M(mid, who), amount: "3,000", receivedDate: day(0), method: "transfer" }));
    }
    const spend = (who: Who, title: string, amount: string, categoryId: string, on = 0, extra: object = {}) =>
      step(`mid expense ${title}`, () => pool.recordPoolExpense.execute(as(who), { tripId: mid, title, amount, spentOn: day(on), categoryId, note: "", chargedTo: "all", ...extra }));
    const e1 = await spend("prae", "ข้าวซอยแม่สาย", "1,250", "food", -1, { note: "รวมน้ำกับไอติมด้วย" });
    const e2 = await spend("prae", "โรงแรมสองคืนใกล้ประตูท่าแพ ห้องแฟมิลี่สองห้องติดกัน", "9,800.50", "stay", -2);
    await spend("prae", "เบียร์ช้าง", "860", "drinks", -1);
    await spend("ton", "ค่ารถแดงเหมาวัน", "2,400", "transport", 0, { chargedTo: "some", member: [M(mid, "ton"), M(mid, "guy"), M(mid, "alex")] });
    await spend("prae", "ATV ม่อนแจ่ม", "4,500", "activities", 0);
    s.ids.midExpense = e1?.expenseId ?? "";
    s.ids.midExpense2 = e2?.expenseId ?? "";
    if (e1) row("pool_expenses", e1.expenseId).receiptFileId = "wreceipt1";
    const adv = (who: Who, title: string, amount: string) => step(`mid adv ${title}`, () => advances.recordAdvance.execute(as(who), { tripId: mid, title, amount, spentOn: day(0), categoryId: "food", note: "", chargedTo: "all" }));
    const a1 = await adv("guy", "มื้อเที่ยงร้านลาบต้นยาง", "1,480");
    const a2 = await adv("guy", "ค่าน้ำมันรถเช่าขากลับจากดอยอินทนนท์และค่าทางด่วน", "2,150.25");
    const a3 = await adv("ton", "กาแฟเช้า", "390");
    const a4 = await adv("alex", "Dinner at the riverside restaurant with live music", "123,456.75");
    s.ids.midAdvPending = a1?.expenseId ?? "";
    s.ids.midAdvApproved = a2?.expenseId ?? "";
    s.ids.midAdvRejected = a3?.expenseId ?? "";
    s.ids.midAdvAlex = a4?.expenseId ?? "";
    if (a1) row("pool_expenses", a1.expenseId).receiptFileId = "wreceipt2";
    if (a2) Object.assign(row("pool_expenses", a2.expenseId), { advanceStatus: "approved", decidedByMemberId: M(mid, "prae"), decidedByName: "แพร", decidedAt: ago(30), receiptFileId: "wreceipt3" });
    if (a3) Object.assign(row("pool_expenses", a3.expenseId), { advanceStatus: "rejected", decidedByMemberId: M(mid, "prae"), decidedByName: "แพร", decidedAt: ago(30), rejectReason: "อันนี้น่าจะเป็นของส่วนตัว ไม่ใช่ของกลาง ลองเช็กอีกทีนะ" });
    const own = await step("mid own", () => advances.recordOwnMoneyCost.execute(as("prae"), { tripId: mid, title: "ค่าเข้าวัดพระธาตุดอยสุเทพ", amount: "350", spentOn: day(0), categoryId: "activities", note: "", chargedTo: "all" }));
    s.ids.midOwn = own?.expenseId ?? "";
    const sideOf = (who: Who, title: string, amount: string, among: Who[]) =>
      step(`mid side ${title}`, () => side.recordSideExpense.execute(as(who), { tripId: mid, title, amount, spentOn: day(0), categoryId: "other", note: "", chargedTo: "some", member: among.map((w) => M(mid, w)) }));
    const s1 = await sideOf("guy", "ค่านวดเท้าร้านข้างโรงแรม", "900", ["ton", "guy", "mint"]);
    const s2 = await sideOf("guy", "ตั๋วโชว์คาบาเร่ต์แถวหน้าพร้อมเครื่องดื่มสองแก้ว", "2,700.75", ["ton", "guy"]);
    const s3 = await sideOf("ton", "ของฝากไส้อั่ว", "1,200", ["ton", "guy", "alex", "prae"]);
    const s4 = await sideOf("prae", "ชานม", "240", ["ton", "prae"]);
    s.ids.midSide = s1?.sideExpenseId ?? "";
    s.ids.midSide2 = s3?.sideExpenseId ?? "";
    if (s1 && s2) {
      const p = await step("mid side pay", () => sidePay.createSideExpensePayment.execute(as("ton"), { tripId: mid, sideExpenseIds: [s1.sideExpenseId] }));
      s.ids.midSidePay = p?.paymentId ?? "";
    }
    if (s3) {
      const p = await step("mid side pay 2", () => sidePay.createSideExpensePayment.execute(as("alex"), { tripId: mid, sideExpenseIds: [s3.sideExpenseId] }));
      s.ids.midSidePay2 = p?.paymentId ?? "";
      if (p) await step("mid side sent", () => sidePay.markSideExpensePaymentSent.execute(as("alex"), { tripId: mid, paymentId: p.paymentId, step: 0 }));
    }
    void s4;
    Object.assign(row("trips", mid), { startDate: day(-2), endDate: day(3) });
    const plan = async (on: number, time: string, title: string, note = "", mapUrl = "") => step(`mid plan ${title}`, () => itinerary.saveItineraryItem.execute(as("ton"), { tripId: mid, date: day(on), time, title, note, mapUrl }));
    await plan(-2, "09:30", "ขึ้นเครื่องที่ดอนเมือง", "เจอกันที่เคาน์เตอร์เช็กอินก่อนเจ็ดโมงครึ่ง", "https://maps.google.com/?q=DMK");
    const today = await plan(0, "08:00", "กาแฟร้านในซอยนิมมาน");
    await plan(0, "13:45", "ขึ้นดอยสุเทพ แล้วแวะถ่ายรูปที่จุดชมวิวกับซื้อของฝากตลาดข้างทาง", "เตรียมผ้าคลุมไหล่ไปด้วย", "https://maps.google.com/?q=doisuthep");
    await plan(0, "", "กินหมูกระทะ");
    await plan(2, "18:00", "ถนนคนเดินวันอาทิตย์");
    s.ids.midItem = (today as { itemId?: string } | undefined)?.itemId ?? "";
    await step("mid left", () => members.markMemberLeft.execute(as("ton"), { tripId: mid, memberId: M(mid, "boy") }));
    if (c1) row("collections", c1.collectionId).dueDate = day(-4);
  }

  // ---------------------------------------------------------------- settling, not started, started, closed
  const settle = async (key: string, name: string, code: string, theme: string) => {
    const id = await makeTrip(key, { name, destination: "Phuket", code, theme, sticker: "desert_island", who: ["prae", "guy", "mint", "alex"] });
    if (!id) return null;
    await step(`${key} name-only`, () => members.addNameOnlyMember.execute(as("ton"), { tripId: id, name: "น้องพลอย" }));
    const c = await step(`${key} c`, () => collections.createCollection.execute(as("ton"), { tripId: id, amount: "5,000", dueDate: day(1) }));
    if (c) for (const who of ["ton", "guy", "prae"] as Who[]) await step(`${key} pay ${who}`, () => payments.recordPayment.execute(as("ton"), { tripId: id, collectionId: c.collectionId, memberId: M(id, who), amount: "5,000", receivedDate: day(0), method: "transfer" }));
    await step(`${key} e`, () => pool.recordPoolExpense.execute(as("ton"), { tripId: id, title: "เรือหางยาว", amount: "8,000", spentOn: day(-1), categoryId: "transport", note: "", chargedTo: "all" }));
    await step(`${key} s`, () => side.recordSideExpense.execute(as("guy"), { tripId: id, title: "ดำน้ำ", amount: "24,000", spentOn: day(-1), categoryId: "activities", note: "", chargedTo: "all" }));
    await step(`${key} s2`, () => side.recordSideExpense.execute(as("prae"), { tripId: id, title: "Beach club", amount: "9,999.99", spentOn: day(-1), categoryId: "drinks", note: "", chargedTo: "all" }));
    Object.assign(row("trips", id), { startDate: day(-8), endDate: day(-3) });
    return id;
  };
  await settle("ready", "ภูเก็ตก่อนเคลียร์เงิน", "HKT", "cobalt");
  const run = await settle("settling", "ภูเก็ตหน้าร้อน", "HKT", "navy");
  const done = await settle("closed", "กระบี่เมื่อปีก่อน", "KBV", "sun");
  for (const [key, id] of [["settling", run], ["closed", done]] as const) {
    if (!id) continue;
    await step(`${key} start`, () => settlement.startSettlement.execute(as("ton"), { tripId: id }));
    const view = await step(`${key} view`, () => settlement.getSettlementFor(as("ton"), id));
    if (view && !settlement.isTryAgain(view)) {
      const v = view as { version: string; transfers: Array<{ transferId: string; from: { kind: string; memberId?: string }; to: { kind: string; memberId?: string } }> };
      s.ids[`${key}Transfers`] = v.transfers.map((t) => t.transferId).join(",");
      s.ids[`${key}Parties`] = JSON.stringify(v.transfers.map((t) => [t.from, t.to]));
      const whoOf = (m?: string) => (Object.keys(PEOPLE) as Who[]).find((w) => tables("members").some((r) => r.$id === m && r.userId === PEOPLE[w].userId));
      const first = v.transfers.find((t) => t.from.kind === "member" && whoOf(t.from.memberId) && whoOf(t.from.memberId) !== "ton");
      if (first) await step(`${key} sent`, () => settlement.markTransferSent.execute(as(whoOf(first.from.memberId)!), { tripId: id, transferId: first.transferId, version: v.version }));
      if (key === "closed") {
        const now = await settlement.readSettlement(db, id);
        if (now && !settlement.isTryAgain(now)) await step("closed close", () => closing.closeTrip.execute(as("ton"), { tripId: id, version: (now as { version: string }).version, confirmUnsettled: "1" }));
      }
    }
  }

  // ---------------------------------------------------------------- archived, no account, Money holder asked, account change waiting
  const old = await makeTrip("archived", { name: "หัวหินวันหยุดยาว", destination: "Hua Hin", code: "HHQ", theme: "mint", sticker: "beach_with_umbrella", who: ["prae"] });
  if (old) await step("archive", () => lifecycle.archiveTrip.execute(as("ton"), { tripId: old }));
  const later = await makeTrip("later", { name: "น่านหน้าหนาว", destination: "Nan", code: "NNT", theme: "sun", sticker: "snow-capped_mountain", later: true, who: ["prae", "guy", "alex"] });
  if (later) await step("later name-only", () => members.addNameOnlyMember.execute(as("ton"), { tripId: later, name: "ลุงสมชาย" }));
  const asked = await makeTrip("asked", { name: "เขาใหญ่สุดสัปดาห์", destination: "Khao Yai", code: "KYI", theme: "cobalt", sticker: "national_park", bank: true, who: ["prae", "guy"] });
  if (asked) {
    await step("asked c", () => collections.createCollection.execute(as("ton"), { tripId: asked, amount: "1,500", dueDate: day(9) }));
    await step("asked propose", () => wallets.proposeMoneyHolder.execute(as("ton"), { tripId: asked, memberId: M(asked, "prae") }));
  }
  const change = await makeTrip("change", { name: "สมุย", destination: "Samui", code: "USM", theme: "tomato", sticker: "palm_tree", bank: true, who: ["prae", "guy"] });
  if (change) {
    const c = await step("change c", () => collections.createCollection.execute(as("ton"), { tripId: change, amount: "4,200", dueDate: day(6), name: "ค่าเรือ" }));
    s.ids.changeC1 = c?.collectionId ?? "";
    if (c) await step("change pay", () => payments.recordPayment.execute(as("ton"), { tripId: change, collectionId: c.collectionId, memberId: M(change, "ton"), amount: "4,200", receivedDate: day(0), method: "transfer" }));
    await step("change account", () => wallets.changeReceivingAccount.execute(as("ton"), { tripId: change, promptPayId: "0898765432" }));
  }
  await makeTrip("empty", { name: "Weekend", destination: "Bangkok", code: "BKK", theme: "forest", sticker: "luggage" });
  await step("personal guy wait", () => personal.setMyPersonalAccount.execute(as("guy"), { promptPayId: "0898765432" }));

  for (const key of ["pre", "mid", "settling", "ready", "closed", "later", "asked", "change"]) {
    const id = s.ids[key];
    if (!id) continue;
    for (const who of Object.keys(PEOPLE) as Who[]) {
      const m = tables("members").find((r) => r.tripId === id && r.userId === PEOPLE[who].userId);
      if (m) s.ids[`${key}.${who}`] = m.$id;
    }
    const extra = tables("members").find((r) => r.tripId === id && !r.userId);
    if (extra) s.ids[`${key}.name`] = extra.$id;
  }
  tables("claude_grants").push(
    { $id: "wgrant0000000000000000000000000000001", $createdAt: ago(5000), $sequence: "g1", userId: PEOPLE.ton.userId, clientId: "https://claude.ai/oauth/mcp-oauth-client-metadata", clientName: null, scope: "trips:read", resource: "x", lastUsedAt: ago(20), tier: null } as never,
    { $id: "wgrant0000000000000000000000000000002", $createdAt: ago(9000), $sequence: "g2", userId: PEOPLE.ton.userId, clientId: "https://a-very-long-subdomain.assistant.example.com/client.json", clientName: null, scope: "trips:read", resource: "x", lastUsedAt: ago(50), tier: "unknown" } as never,
  );
}
