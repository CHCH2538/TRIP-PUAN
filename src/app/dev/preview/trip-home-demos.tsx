// SUC-15 Trip home for the design system preview (dev only): every phase and state of ui-v1 S06a–S06d.
// A server component, like TripHome. Each demo sits in a phone frame whose transform pins the
// fixed tab bar inside it.
import type { ReactNode } from "react";
import { Banner } from "@/components/tp/banner";
import { Section } from "@/components/tp/section";
import { Toast } from "@/components/tp/toast";
import { TripHome } from "@/app/(app)/trips/[tripId]/_components/trip-home";
import { collection, homeProps, whoPaid } from "@/app/(app)/trips/[tripId]/_components/home-fixtures";
import type { HomePool, TripHomeProps } from "@/app/(app)/trips/[tripId]/_components/types";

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

/** The viewer pays one Member (the pay box's Settling rows). */
const TRANSFERS: NonNullable<TripHomeProps["transfers"]> = [
  { transferId: "x1", from: { kind: "member", memberId: "m2", displayName: "นุ่น", isMe: true }, to: { kind: "member", memberId: "m5", displayName: "ต้น", isMe: false }, satang: 77_000, status: "todo", receiverHasPromptPay: true, href: "#settlement-sheets" },
];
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
  { itemId: "i1", time: "09:00", title: "teamLab Planets" },
  { itemId: "i2", time: "13:30", title: "ราเมนอิจิรันที่ชิบูย่า" },
  { itemId: "i3", time: "19:00", title: "อาหารเย็น" },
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
      <State id="owe" label="pay box: one Collection due · Collection 2 payable early (the line under the button)">
        {Home({})}
      </State>
      <State id="waiting" label="Slip waiting for the Money holder · กาย part paid (C-23)">
        {Home({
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
          collections: [collection(1, { rejection: { byName: "แพร", reason: "ชื่อบัญชีคนรับในสลิปไม่ใช่แพร เช็กว่าโอนถูกบัญชีแล้วส่งสลิปใหม่ได้เลย" } }), C2_EARLY],
        })}
      </State>
      <State id="partial" label="part paid · overdue">
        {Home({
          collections: [collection(1, { status: "partial", paidSatang: 600_000, remainingSatang: 400_000 }, { isOverdue: true }), C2_EARLY],
        })}
      </State>
      <State id="paid" label="you paid (Slip) · overpaid Collection 2 recorded by hand">
        {Home({
          pool: { ...FULL, walletSatang: 5_200_000, collectedSatang: 5_200_000, targetSatang: 9_000_000 },
          collections: [
            collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0, paidVia: "slip", confirmedByName: "แพร", confirmedOn: "2027-01-03" }, { paidCount: 5, members: whoPaid(["ต้น", "นุ่น", "มิ้นท์", "บอม", "แพร"]) }),
            collection(2, { status: "paid", owedSatang: 500_000, paidSatang: 600_000, remainingSatang: 0, paidVia: "manual", confirmedByName: "แพร", confirmedOn: "2027-01-10" }, { paidCount: 3, members: whoPaid(["ต้น", "นุ่น", "แพร"]) }),
          ],
        })}
      </State>
      <State id="request" label="asked to become Money holder: the whole sun Banner links to the request (beats the waiting banner)">
        {Home({
          moneyHolderRequest: { requestedBy: "ต้น", href: "#home-request" },
          collections: [collection(1, { status: "waiting", slipSentOn: "2027-01-04" }), C2_EARLY],
        })}
      </State>
      <State id="new-round" label="Trip creator, a Collection exists · deleted toast above the tab bar">
        {Home({ viewer: CREATOR, collections: [collection(1), C2_EARLY] })}
        <Toast aboveTabBar message="ลบเก็บเงินรอบที่ 3 แล้ว" />
      </State>
      <State id="exempt" label="exempt from one Collection">
        {Home({ collections: [collection(1), collection(2, { status: "exempt", owedSatang: 0, remainingSatang: 0 }, { paidCount: 2, memberCount: 5 })] })}
      </State>
      <State id="holder" label="Money holder: badge, approvals slot and tab count · dark Trip colour (navy)">
        {Home({ trip: { ...homeProps().trip, look: { code: "HND", theme: "navy", sticker: "tokyo_tower" } }, viewer: HOLDER, approvalsSlot: APPROVALS, tabBadges: { mine: 1 }, collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0, paidVia: "manual", confirmedByName: "แพร", confirmedOn: "2027-01-03" }), C2_EARLY] })}
      </State>
      <State id="twenty" label="20 Members, long names (stress)">
        {Home({
          trip: { ...homeProps().trip, name: "ทริปญี่ปุ่นรวมแก๊งมหาวิทยาลัยฉลองเรียนจบ โตเกียว โอซาก้า เกียวโต", destination: "โตเกียว โอซาก้า เกียวโต", memberCount: 20 },
          viewer: CREATOR,
          collections: [
            collection(1, {}, { name: "ค่ามัดจำที่พักเรียวกังกับตั๋วรถไฟชินคันเซ็นทั้งทริป", paidCount: 12, memberCount: 20, members: whoPaid(TWENTY.slice(0, 12), TWENTY) }),
          ],
        })}
      </State>

      <h3 className="m-0 mt-8 text-[15px] font-bold" lang="en">Trip (S06b)</h3>
      <State id="trip-none" label="no expenses yet (Stage 1 today): Balance null, everyone paid">
        {Home({ phaseInfo: { phase: "trip", day: 1, days: 5 }, pool: FULL, collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 })] })}
      </State>
      <State id="trip-recent" label="Balance, a Collection still unpaid, Side payments owed (two rows: the button opens /pay), วันนี้ row (the first two of today's items)">
        {Home({
          phaseInfo: { phase: "trip", day: 2, days: 5 },
          pool: { ...FULL, walletSatang: 1_842_000, spentSatang: 4_158_000 },
          balance: { satang: 275_000, hasShares: true },
          collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 }), collection(2, {}, { isEarly: false, paidCount: 5, members: whoPaid(["ต้น", "กาย", "มิ้นท์", "บอม", "แพร"]) })],
          sidePayments: { canPay: true, groups: [{ payee: { memberId: "m3", displayName: "บอม" }, bills: [{ satang: 30_000, paymentId: null }, { satang: 20_000, paymentId: null }] }] },
          itinerary: ITINERARY_TODAY,
          hrefs: { ...homeProps().hrefs, itinerary: "#" },
        })}
      </State>
      <State id="trip-all-paid" label="everyone paid: the pay box says nothing is left to pay">
        {Home({
          phaseInfo: { phase: "trip", day: 2, days: 5 },
          viewer: CREATOR,
          pool: { ...FULL, walletSatang: 1_842_000, spentSatang: 4_158_000 },
          collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 })],
        })}
      </State>

      <h3 className="m-0 mt-8 text-[15px] font-bold" lang="en">Settling (S06c)</h3>
      <State id="settle-owes" label="my Balance: owes · mixed Trip colour">
        {Home({ trip: { ...homeProps().trip, look: { code: "HND", theme: "mix-200-pastel", sticker: "tokyo_tower" } }, phaseInfo: { phase: "settling" }, pool: { ...FULL, walletSatang: 0, spentSatang: 6_000_000 }, balance: { satang: -77_000, hasShares: true }, settlementSlot: SETTLEMENT, transfers: TRANSFERS })}
      </State>
      <State id="settle-owed" label="my Balance: owed money">
        {Home({ phaseInfo: { phase: "settling" }, pool: { ...FULL, walletSatang: 0, spentSatang: 6_000_000 }, balance: { satang: 108_000, hasShares: true }, settlementSlot: SETTLEMENT })}
      </State>
      <State id="settle-creator" label="Trip creator: the pay box with nothing to transfer, then the Settlement slot">
        {Home({ phaseInfo: { phase: "settling" }, viewer: CREATOR, pool: { ...FULL, walletSatang: 0, spentSatang: 6_000_000 }, balance: { satang: 108_000, hasShares: true }, settlementSlot: SETTLEMENT, collections: [collection(1, { status: "paid", paidSatang: 1_000_000, remainingSatang: 0 }, { paidCount: 6 })] })}
      </State>
      <State id="settle-null" label="Balance null (Stage 1)">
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
