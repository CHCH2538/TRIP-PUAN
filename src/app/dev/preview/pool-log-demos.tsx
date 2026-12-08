// SUC-14 Pool log and change history for the design system preview (dev only): every state.
// The live screen with working filters is at /dev/preview/pool-log.
import type { ReactNode } from "react";
import { Section } from "@/components/tp/section";
import { TopBar } from "@/components/tp/top-bar";
import { tripStyle } from "@/components/tp/trip-style";
import { PoolLogScreen } from "@/app/(app)/trips/[tripId]/pool-log/_components/pool-log-screen";
import { poolLogMoreHref } from "@/app/(app)/trips/[tripId]/pool-log/_components/pool-log-href";
import type { PoolLogFilters } from "@/app/(app)/trips/[tripId]/pool-log/_components/types";
import { ChangeHistory } from "@/app/(app)/trips/[tripId]/pool-log/history/_components/change-history";
import {
  CHANGES,
  EXPENSE_CHANGES,
  OWN_MONEY_CHANGES,
  OWN_MONEY_ENTRIES,
  OWN_MONEY_OWED,
  POOL_ENTRIES,
  POOL_OPTIONS,
  POOL_TOTALS,
  RECEIPT_MISSING_ENTRIES,
  STAGE2_ENTRIES,
  STAGE2_OPTIONS,
  STAGE2_TOTALS,
  filterPoolLog,
} from "./pool-log-fixtures";

const BASE = "/dev/preview/pool-log";
const HISTORY = `${BASE}/history`;

function State({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <p className="m-0 mb-2 text-small text-ink-muted" lang="en">
        {label}
      </p>
      {children}
    </div>
  );
}

function Screen({ title, back, children }: { title: string; back: string; children: ReactNode }) {
  return (
    <div className="border-2 border-dashed border-line px-3 pb-4" style={tripStyle("tomato")}>
      <TopBar as="h2" title={title} backHref={back} />
      {children}
    </div>
  );
}

function Log({ filters = {}, more, stage2 }: { filters?: PoolLogFilters; more?: boolean; stage2?: boolean }) {
  const { entries, match } = filterPoolLog(filters, stage2 ? STAGE2_ENTRIES : POOL_ENTRIES);
  return (
    <Screen title="กองกลาง" back="#poollog">
      <PoolLogScreen
        totals={stage2 ? STAGE2_TOTALS : POOL_TOTALS}
        entries={more ? entries.slice(0, 4) : entries}
        filters={filters}
        filterOptions={stage2 ? STAGE2_OPTIONS : POOL_OPTIONS}
        match={match}
        basePath={BASE}
        historyHref={HISTORY}
        moreHref={more ? poolLogMoreHref(BASE, filters) : undefined}
      />
    </Screen>
  );
}

export function PoolLogDemos() {
  return (
    <>
      <State label="S12 list: totals, history link, search, filters, by day; Collection 2 has a custom name; กาย recorded by hand">
        <Log />
      </State>
      <State label="S12 list, first page: ดูเพิ่ม adds 30 (?limit=60)">
        <Log more />
      </State>
      <State label="S12 empty: totals at ฿0, no search or filters, history link stays">
        <Screen title="กองกลาง" back="#poollog">
          <PoolLogScreen
            totals={{ inSatang: 0, outSatang: 0, poolSatang: 0, shortfallSatang: 0 }}
            entries={[]}
            filters={{}}
            filterOptions={{ members: POOL_OPTIONS.members, collections: [], days: [] }}
            basePath={BASE}
            historyHref={HISTORY}
          />
        </Screen>
      </State>
      <State label="S12 filtered by Member (นุ่น, the viewer): count and total replace the totals">
        <Log filters={{ member: "m3" }} />
      </State>
      <State label="S12 search + Collection filter">
        <Log filters={{ q: "ก", collection: "c1" }} />
      </State>
      <State label="S12 filtered-empty: two filters, nothing matches">
        <Log filters={{ member: "m4", collection: "c2" }} />
      </State>
      <State label="S12 search-empty: names the search">
        <Log filters={{ q: "บอล" }} />
      </State>
      <State label="Stage 2 look-ahead: Shortfall in the totals (ขาด, tomato, alert icon)">
        <Screen title="กองกลาง" back="#poollog">
          <PoolLogScreen
            totals={{ inSatang: 6_000_000, outSatang: 6_324_000, poolSatang: 0, shortfallSatang: 324_000 }}
            entries={POOL_ENTRIES.slice(0, 2)}
            filters={{}}
            filterOptions={POOL_OPTIONS}
            basePath={BASE}
            historyHref={HISTORY}
          />
        </Screen>
      </State>

      <State label="SUC-20 Pool expenses in the log: square out tiles, “อาหาร · หาร 6 คน”, เงินเข้า / เงินออก and หมวด filters (first 6)">
        <Screen title="กองกลาง" back="#poollog">
          <PoolLogScreen
            totals={STAGE2_TOTALS}
            entries={STAGE2_ENTRIES.slice(0, 6)}
            filters={{}}
            filterOptions={STAGE2_OPTIONS}
            basePath={BASE}
            historyHref={HISTORY}
            moreHref={poolLogMoreHref(BASE, {})}
          />
        </Screen>
      </State>
      <State label="SUC-63 no Receipt: a short title stays whole, the pill wraps under it">
        <Screen title="กองกลาง" back="#poollog">
          <PoolLogScreen
            totals={STAGE2_TOTALS}
            entries={RECEIPT_MISSING_ENTRIES}
            filters={{}}
            filterOptions={STAGE2_OPTIONS}
            basePath={BASE}
            historyHref={HISTORY}
            moreHref={poolLogMoreHref(BASE, {})}
          />
        </Screen>
      </State>
      <State label="SUC-84 own-money costs: a row each (no Receipt pill while it has none, no money in or out), and the box of what the Pool owes แพร. The totals are the same as without them">
        <Screen title="กองกลาง" back="#poollog">
          <PoolLogScreen
            totals={STAGE2_TOTALS}
            entries={OWN_MONEY_ENTRIES}
            owed={OWN_MONEY_OWED}
            filters={{}}
            filterOptions={STAGE2_OPTIONS}
            basePath={BASE}
            historyHref={HISTORY}
          />
        </Screen>
      </State>
      <State label="SUC-84 Change history: แพร added it; ต้น edited and deleted costs of hers, so the row names her">
        <Screen title="ประวัติการแก้ไข" back="#poollog">
          <ChangeHistory changes={OWN_MONEY_CHANGES} />
        </Screen>
      </State>
      <State label="SUC-20 filtered to money out (?dir=out)">
        <Log stage2 filters={{ dir: "out" }} />
      </State>
      <State label="SUC-20 filtered by category (?category=transport): เงินออก shows as on">
        <Log stage2 filters={{ category: "transport" }} />
      </State>
      <State label="SUC-20 change history: Pool expense created, edited (amount, title, category, หารกับ, date, note), deleted with reason">
        <Screen title="ประวัติการแก้ไข" back="#poollog">
          <ChangeHistory changes={EXPENSE_CHANGES} />
        </Screen>
      </State>
      <State label="SUC-20 change history: one expense (?record=x3)">
        <Screen title="ประวัติการแก้ไข" back="#poollog">
          <ChangeHistory
            changes={EXPENSE_CHANGES.filter((c) => c.subject.recordId === "x3")}
            recordFilter={{ subject: EXPENSE_CHANGES[1]!.subject, clearHref: HISTORY }}
          />
        </Screen>
      </State>

      <State label="Change history: create (slip, manual, Collection), edit (amount, one Member, due date, name), delete with reason">
        <Screen title="ประวัติการแก้ไข" back="#poollog">
          <ChangeHistory changes={CHANGES} moreHref={`${HISTORY}?limit=60`} />
        </Screen>
      </State>
      <State label="Change history: one record (?record=c2)">
        <Screen title="ประวัติการแก้ไข" back="#poollog">
          <ChangeHistory
            changes={CHANGES.filter((c) => c.subject.recordId === "c2")}
            recordFilter={{ subject: CHANGES[2]!.subject, clearHref: HISTORY }}
          />
        </Screen>
      </State>
      <State label="Change history empty">
        <Screen title="ประวัติการแก้ไข" back="#poollog">
          <ChangeHistory changes={[]} />
        </Screen>
      </State>
      <Section title="Live screen" as="h3" link={{ href: BASE, label: "เปิด /dev/preview/pool-log" }} />
    </>
  );
}
