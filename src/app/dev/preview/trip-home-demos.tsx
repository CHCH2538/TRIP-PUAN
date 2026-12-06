// SUC-15 Trip home for the design system preview (dev only): every phase and state of ui-v1 S06a–S06d.
// A server component, like TripHome. Each demo sits in a phone frame whose transform pins the
// fixed tab bar inside it.
import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { Amount, Banner, List, ListRow, RowIcon, Section, Toast } from "@/components/tp";
import { TripHome } from "@/app/(app)/trips/[tripId]/_components/trip-home";
import { PoolLogList } from "@/app/(app)/trips/[tripId]/pool-log/_components/pool-log-list";
import { collection, homeProps, whoPaid } from "@/app/(app)/trips/[tripId]/_components/home-fixtures";
import type { HomePool, TripHomeProps } from "@/app/(app)/trips/[tripId]/_components/types";
import { POOL_ENTRIES } from "./pool-log-fixtures";
import { SpendingSection } from "@/app/(app)/trips/[tripId]/_components/spending/spending-section";
import { CATEGORIES_D3, CATEGORIES_LONG, SPENDING_POOL_LOG_HREF, tripDays } from "@/app/(app)/trips/[tripId]/_components/spending/spending-fixtures";

function State({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div id={`home-${id}`} className="mt-6 scroll-mt-4">
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      <div className="relative overflow-hidden border-2 border-dashed border-line px-4 [transform:translateZ(0)]">{children}</div>
    </div>
  );
}

const Home = (extra: Partial<TripHomeProps>) => <TripHome {...homeProps(extra)} />;

/** What the page renders: SUC-14's PoolLogList with no day headings, the day in each row. */
const RECENT_IN = <PoolLogList entries={POOL_ENTRIES.slice(0, 3)} grouping="none" />;
/** Stands in for Stage 2 expense rows. */
const RECENT_OUT = (
  <List>
    <ListRow lead={<RowIcon icon={ArrowUpRight} />} title="ของฝากที่ดองกิ" sub="ช้อปปิ้ง · หาร 6 คน · ต้น" end={<Amount satang={-216_000} size="sm" />} />
    <ListRow lead={<RowIcon icon={ArrowUpRight} />} title="ยากินิกุมื้อเย็น" sub="อาหาร · หาร 6 คน · แพร" end={<Amount satang={-420_000} size="sm" />} />
  </List>
);
/** SUC-25's spending section as the page passes it: day 2 (฿41,580) and day 4 (฿63,240, 7 categories). */
const SPENDING_D2 = (
  <SpendingSection
    categories={CATEGORIES_D3.filter((c) => ["stay", "transport", "food"].includes(c.categoryId)).map((c) => ({
      ...c,
      satang: { stay: 2_400_000, transport: 1_164_000, food: 594_000 }[c.categoryId as "stay" | "transport" | "food"],
    }))}
    days={tripDays(3, 5, [3_180_000, 978_000])}
    today="2027-04-04"
    poolLogHref={SPENDING_POOL_LOG_HREF}
    remember={false}
  />
);
const SPENDING_D4 = (
  <SpendingSection
    categories={CATEGORIES_LONG}
    days={tripDays(3, 5, [3_180_000, 978_000, 1_530_000, 636_000])}
    today="2027-04-06"
    poolLogHref={SPENDING_POOL_LOG_HREF}
    remember={false}
  />
);
/** Stands in for SUC-27's Settlement transfers. */
const SETTLEMENT = (
  <Section title="ที่ฉันต้องโอน">
    <p className="m-0 mt-3 text-small text-ink-muted" lang="en">
      SUC-27 settlementSlot (Stage 3)
    </p>
  </Section>
);
/** Stands in for SUC-13's approvals block. */
const APPROVALS = (
  <div className="mt-4">
    <Banner variant="info" title="รออนุมัติ 1 รายการ" body="SUC-13 approvalsSlot" />
  </div>
);

const NONE: HomePool = { walletSatang: 0, collectedSatang: 0, targetSatang: 0, spentSatang: 0, shortfallSatang: 0 };
const FULL: HomePool = { walletSatang: 6_000_000, collectedSatang: 6_000_000, targetSatang: 6_000_000, spentSatang: 0, shortfallSatang: 0 };
const C2_EARLY = collection(2, { owedSatang: 500_000, remainingSatang: 500_000 }, { paidCount: 2, members: whoPaid(["ต้น", "แพร"]) });
const CREATOR = { memberId: "m0", displayName: "ต้น", isCreator: true, isMoneyHolder: false, canCreateCollection: true };
const HOLDER = { memberId: "m5", displayName: "แพร", isCreator: false, isMoneyHolder: true, canCreateCollection: true };
const TWENTY = ["ต้น", "กาย", "นุ่น", "มิ้นท์", "บอม", "แพร", "จูน", "ฟ้า", "เบียร์", "ปอนด์", "ข้าวฟ่าง", "ชมพู่", "โอ๊ต", "แนน", "พลอย", "ภูมิ", "กอล์ฟ", "เฟิร์น", "ไอซ์", "วรรณวิสาข์"];
const ITINERARY_TODAY = [
  { itemId: "i1", date: "2027-04-04", time: "09:00", title: "teamLab Planets", note: "ตั๋วอยู่ในกลุ่ม LINE", isToday: true },
  { itemId: "i2", date: "2027-04-04", time: "13:30", title: "ราเมนอิจิรันที่ชิบูย่า", isToday: true },
  { itemId: "i3", date: "2027-04-05", time: "07:00", title: "ตลาดปลาสึกิจิ", note: "นั่งรถไฟสาย Hibiya", isToday: false },
];

export function TripHomeDemos() {
  return (
    <>
      <p className="m-0 mt-2 text-small text-ink-muted" lang="en">
        TripHome from trips/[tripId]/_components. The Pool log slot holds the real PoolLogList (grouping none); spending, Settlement, approvals and expense rows are stand-ins.
      </p>

      <h3 className="m-0 mt-6 text-[15px] font-bold" lang="en">Pre-trip (S06a)</h3>
      <State id="none-creator" label="no Collection yet · Trip creator">
        {Home({ viewer: CREATOR, pool: NONE, collections: [] })}
      </State>
      <State id="none-member" label="no Collection yet · Member">
        {Home({ pool: NONE, collections: [] })}
      </State>
      <State id="no-account-creator" label="SUC-86 no Trip account yet · Trip creator: holds the money for now, the way to choose a Money holder">
        {Home({ viewer: { ...CREATOR, isMoneyHolder: true, canCreateCollection: false }, pool: NONE, collections: [], noTripAccount: { creatorName: "ต้น" } })}
      </State>
      <State id="no-account-member" label="SUC-86 no Trip account yet · Member: nothing to pay">
        {Home({ pool: NONE, collections: [], noTripAccount: { creatorName: "ต้น" } })}
      </State>
      <State id="no-account-asked" label="SUC-86 no Trip account yet · แพร was asked and has not answered">
        {Home({ pool: NONE, collections: [], noTripAccount: { creatorName: "ต้น", askedName: "แพร" } })}
      </State>
      <State id="owe" label="you owe · Collection 2 payable early · recent Pool log · Itinerary">
        {Home({ recentPoolLog: RECENT_IN, itinerary: ITINERARY_TODAY.map((i) => ({ ...i, date: "2027-04-03", isToday: false })), hrefs: { ...homeProps().hrefs, itinerary: "#" } })}
      </State>
      <State id="waiting" label="Slip waiting for the Money holder · กาย part paid (C-23)">
        {Home({
          recentPoolLog: RECENT_IN,
          collections: [
            collection(1, { status: "waiting", slipSentOn: "2027-01-04" }, {
              members: whoPaid(["ต้น", "มิ้นท์", "บอม", "แพร"], undefined, ["นุ่น"]).map((m) =>
                m.displayName === "กาย" ? { ...m, status: "partial" as const } : m,
              ),
            }),
            C2_EARLY,
          ],
        })}
      </State>
      <State id="rejected" label="Slip rejected (reason in the Money holder's words)">
        {Home({
          recentPoolLog: RECENT_IN,
          collections: [collection(1, { rejection: { byName: "แพร", reason: "ชื่อบัญชีคนรับในสลิปไม่ใช่แพร เช็กว่าโอนถูกบัญชีแล้วส่งสลิปใหม่ได้เลย" } }), C2_EARLY],
        })}
      </State>
      <State id="partial" label="part paid · overdue">
        {Home({
          recentPoolLog: RECENT_IN,
          collections: [collection(1, { status: "partial", paidSatang: 600_000, remainingSatang: 400_000 }, { isOverdue: true }), C2_EARLY],
        })}
      </State>
      <State id="paid" label="you paid (Slip) · overpaid Collection 2 recorded by hand">
        {Home({
          pool: { ...FULL, walletSatang: 5_200_000, collectedSatang: 5_200_000, targetSatang: 9_000_000 },
          recentPoolLog: RECENT_IN,
          collections: [
            collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0, paidVia: "slip", confirmedByName: "แพร", confirmedOn: "2027-01-03" }, { paidCount: 5, members: whoPaid(["ต้น", "นุ่น", "มิ้นท์", "บอม", "แพร"]) }),
            collection(2, { status: "paid", owedSatang: 500_000, paidSatang: 600_000, remainingSatang: 0, paidVia: "manual", confirmedByName: "แพร", confirmedOn: "2027-01-10" }, { paidCount: 3, members: whoPaid(["ต้น", "นุ่น", "แพร"]) }),
          ],
        })}
      </State>
      <State id="request" label="asked to become Money holder: the whole sun Banner links to the request (beats the waiting banner)">
        {Home({
          moneyHolderRequest: { requestedBy: "ต้น", href: "#home-request" },
          recentPoolLog: RECENT_IN,
          collections: [collection(1, { status: "waiting", slipSentOn: "2027-01-04" }), C2_EARLY],
        })}
      </State>
      <State id="new-round" label="Trip creator, a Collection exists: เก็บเงินรอบใหม่ in the Collections head · deleted toast above the tab bar">
        {Home({ viewer: CREATOR, recentPoolLog: RECENT_IN, collections: [collection(1), C2_EARLY] })}
        <Toast aboveTabBar message="ลบเก็บเงินรอบที่ 3 แล้ว" />
      </State>
      <State id="exempt" label="exempt from one Collection">
        {Home({ collections: [collection(1), collection(2, { status: "exempt", owedSatang: 0, remainingSatang: 0 }, { paidCount: 2, memberCount: 5 })] })}
      </State>
      <State id="holder" label="Money holder: badge, approvals slot and tab count · dark Trip colour (navy)">
        {Home({ trip: { ...homeProps().trip, look: { code: "HND", theme: "navy", sticker: "tokyo_tower" } }, viewer: HOLDER, approvalsSlot: APPROVALS, approvalsCount: 1, recentPoolLog: RECENT_IN, collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0, paidVia: "manual", confirmedByName: "แพร", confirmedOn: "2027-01-03" }), C2_EARLY] })}
      </State>
      <State id="twenty" label="20 Members, long names (stress)">
        {Home({
          trip: { ...homeProps().trip, name: "ทริปญี่ปุ่นรวมแก๊งมหาวิทยาลัยฉลองเรียนจบ โตเกียว โอซาก้า เกียวโต", destination: "โตเกียว โอซาก้า เกียวโต", memberCount: 20 },
          viewer: CREATOR,
          collections: [
            collection(1, {}, { name: "ค่ามัดจำที่พักเรียวกังกับตั๋วรถไฟชินคันเซ็นทั้งทริป", paidCount: 12, memberCount: 20, members: whoPaid(TWENTY.slice(0, 12), TWENTY) }),
          ],
          itinerary: [{ itemId: "x", date: "2027-04-03", time: "06:45", title: "เช็กอินที่สนามบินสุวรรณภูมิ เคาน์เตอร์ M ประตูทางออก 7 ชั้น 4", note: "เจอกันหน้าร้านกาแฟก่อนเช็กอินอย่างน้อยสองชั่วโมงครึ่ง เผื่อรถติด", isToday: false }],
        })}
      </State>

      <h3 className="m-0 mt-8 text-[15px] font-bold" lang="en">Trip (S06b)</h3>
      <State id="trip-none" label="no expenses yet (Stage 1 today): Balance null, everyone paid">
        {Home({ phaseInfo: { phase: "trip", day: 1, days: 5 }, pool: FULL, collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 })] })}
      </State>
      <State id="trip-recent" label="Balance, a Collection still unpaid, spending slot, Itinerary today">
        {Home({
          phaseInfo: { phase: "trip", day: 2, days: 5 },
          pool: { ...FULL, walletSatang: 1_842_000, spentSatang: 4_158_000 },
          balance: { satang: 275_000, hasShares: true },
          collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 }), collection(2, {}, { isEarly: false, paidCount: 5, members: whoPaid(["ต้น", "กาย", "มิ้นท์", "บอม", "แพร"]) })],
          spendingSlot: SPENDING_D2,
          recentPoolLog: RECENT_OUT,
          itinerary: ITINERARY_TODAY,
          hrefs: { ...homeProps().hrefs, itinerary: "#" },
        })}
      </State>
      <State id="trip-all-paid" label="everyone paid · Trip creator: the Collections head keeps เก็บเงินรอบใหม่ over จ่ายครบทุกรอบแล้ว">
        {Home({
          phaseInfo: { phase: "trip", day: 2, days: 5 },
          viewer: CREATOR,
          pool: { ...FULL, walletSatang: 1_842_000, spentSatang: 4_158_000 },
          collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 })],
          recentPoolLog: RECENT_OUT,
        })}
      </State>
      <State id="trip-shortfall" label="Shortfall banner">
        {Home({
          phaseInfo: { phase: "trip", day: 4, days: 5 },
          pool: { walletSatang: 0, collectedSatang: 6_000_000, targetSatang: 6_000_000, spentSatang: 6_324_000, shortfallSatang: 324_000 },
          balance: { satang: -86_000, hasShares: true },
          collections: [],
          spendingSlot: SPENDING_D4,
          recentPoolLog: RECENT_OUT,
        })}
      </State>
      <State id="trip-shortfall-topup" label="Shortfall · Money holder: เก็บเงินเพิ่ม opens a new Collection with ?topUp=1">
        {Home({
          phaseInfo: { phase: "trip", day: 4, days: 5 },
          viewer: HOLDER,
          pool: { walletSatang: 0, collectedSatang: 6_000_000, targetSatang: 6_000_000, spentSatang: 6_324_000, shortfallSatang: 324_000 },
          balance: { satang: 54_000, hasShares: true },
          collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 })],
          spendingSlot: SPENDING_D4,
          recentPoolLog: RECENT_OUT,
        })}
      </State>

      <h3 className="m-0 mt-8 text-[15px] font-bold" lang="en">Settling (S06c)</h3>
      <State id="settle-owes" label="my Balance: owes · mixed Trip colour">
        {Home({ trip: { ...homeProps().trip, look: { code: "HND", theme: "mix-200-pastel", sticker: "tokyo_tower" } }, phaseInfo: { phase: "settling" }, pool: { ...FULL, walletSatang: 0, spentSatang: 6_000_000 }, balance: { satang: -77_000, hasShares: true }, settlementSlot: SETTLEMENT, recentPoolLog: RECENT_OUT })}
      </State>
      <State id="settle-owed" label="my Balance: owed money">
        {Home({ phaseInfo: { phase: "settling" }, pool: { ...FULL, walletSatang: 0, spentSatang: 6_000_000 }, balance: { satang: 108_000, hasShares: true }, settlementSlot: SETTLEMENT, recentPoolLog: RECENT_OUT })}
      </State>
      <State id="settle-creator" label="Trip creator: Settlement, then the Collections head with เก็บเงินรอบใหม่">
        {Home({ phaseInfo: { phase: "settling" }, viewer: CREATOR, pool: { ...FULL, walletSatang: 0, spentSatang: 6_000_000 }, balance: { satang: 108_000, hasShares: true }, settlementSlot: SETTLEMENT, recentPoolLog: RECENT_OUT, collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 })] })}
      </State>
      <State id="settle-null" label="Balance null (Stage 1): Pool wallet hero fallback, empty Pool log">
        {Home({ phaseInfo: { phase: "settling" }, pool: FULL, collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 })] })}
      </State>

      <h3 className="m-0 mt-8 text-[15px] font-bold" lang="en">Closed (S06d)</h3>
      <State id="closed" label="read-only summary">
        {Home({
          phaseInfo: { phase: "closed", closedOn: "2027-04-12" },
          viewer: CREATOR,
          pool: { walletSatang: 0, collectedSatang: 6_000_000, targetSatang: 6_000_000, spentSatang: 6_324_000, shortfallSatang: 0 },
          collections: [],
          closedSettlement: { href: "#closed", received: 4, total: 4 },
        })}
      </State>
      <State id="closed-open" label="closed with 2 of 4 transfers still open (SUC-28): the hero says so">
        {Home({
          phaseInfo: { phase: "closed", closedOn: "2027-04-12" },
          pool: { walletSatang: 0, collectedSatang: 6_000_000, targetSatang: 6_000_000, spentSatang: 6_324_000, shortfallSatang: 0 },
          collections: [],
          closedSettlement: { href: "#closed-open", received: 2, total: 4 },
        })}
      </State>
    </>
  );
}
