// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { getStrings } from "@/strings";
import TripHomeLoading from "@/app/(app)/trips/[tripId]/loading";
import PoolLogLoading from "@/app/(app)/trips/[tripId]/pool-log/loading";
import ChangeHistoryLoading from "@/app/(app)/trips/[tripId]/pool-log/history/loading";
import CollectionLoading from "@/app/(app)/trips/[tripId]/collections/[collectionId]/loading";
import PayLoading from "@/app/(app)/trips/[tripId]/collections/[collectionId]/pay/loading";
import SlipLoading from "@/app/(app)/trips/[tripId]/collections/[collectionId]/slip/loading";
import NewCollectionLoading from "@/app/(app)/trips/[tripId]/collections/new/loading";
import MembersLoading from "@/app/(app)/trips/[tripId]/members/loading";
import InviteLoading from "@/app/(app)/trips/[tripId]/invite/loading";
import SettingsLoading from "@/app/(app)/trips/[tripId]/settings/loading";
import LineGroupLoading from "@/app/(app)/trips/[tripId]/line-group/loading";
import JoinLoading from "@/app/(app)/join/[token]/loading";
import NewTripLoading from "@/app/(app)/trips/new/loading";
import ReceivingAccountLoading from "@/app/(app)/trips/[tripId]/promptpay/loading";
import ItineraryLoading from "@/app/(app)/trips/[tripId]/itinerary/loading";
import SettlementLoading from "@/app/(app)/trips/[tripId]/settlement/loading";
import ApprovalsLoading from "@/app/(app)/trips/[tripId]/approvals/loading";
import MyAdvancesLoading from "@/app/(app)/trips/[tripId]/advances/loading";
import AdvanceLoading from "@/app/(app)/trips/[tripId]/advances/[advanceId]/loading";
import SideExpensesLoading from "@/app/(app)/trips/[tripId]/side-expenses/loading";
import SideExpenseLoading from "@/app/(app)/trips/[tripId]/side-expenses/[sideExpenseId]/loading";
import PoolExpenseLoading from "@/app/(app)/trips/[tripId]/expenses/[expenseId]/loading";
import BalanceLoading from "@/app/(app)/trips/[tripId]/balance/[memberId]/loading";

const s = getStrings();

afterEach(cleanup);

// [name, loading.tsx, the real title it shows (null when the title is data)]
const SCREENS: [string, () => Promise<ReactNode>, string | null][] = [
  ["S06 Trip home", TripHomeLoading, null],
  ["S12 Pool log", PoolLogLoading, s.tripHome.tabs.pool],
  ["S12 Change history", ChangeHistoryLoading, s.poolLog.history.title],
  ["S08 Collection", CollectionLoading, null],
  ["S09 Pay", PayLoading, s.pay.title],
  ["S10 Send a Slip", SlipLoading, null],
  ["S07 New Collection", NewCollectionLoading, s.collections.new.title],
  ["S16 Members", MembersLoading, null],
  ["S04 Invite", InviteLoading, s.members.invite.title],
  ["Trip settings", SettingsLoading, s.trip.settings.title],
  ["LINE group", LineGroupLoading, s.lineGroup.title],
  ["S05 Join", JoinLoading, null],
  ["S03 Create trip", NewTripLoading, s.createTrip.title],
  // SUC-63: the generic skeleton, for screens that used to fall back to the Trip home's.
  ["Change receiving account", ReceivingAccountLoading, s.receivingAccount.change.title],
  ["Itinerary", ItineraryLoading, s.itinerary.title],
  ["Settlement", SettlementLoading, s.settlement.list.screenTitle],
  ["Approvals", ApprovalsLoading, s.approvals.title],
  ["My Advances", MyAdvancesLoading, s.advances.mine.title],
  ["An Advance", AdvanceLoading, s.advances.detail.title],
  ["Side expenses", SideExpensesLoading, s.sideExpenses.list.title],
  ["A Side expense", SideExpenseLoading, s.sideExpenses.detail.title],
  ["A Pool expense", PoolExpenseLoading, s.expenses.detail.title],
  ["A Member's Balance", BalanceLoading, null],
];

describe.each(SCREENS)("%s loading", (_name, Loading, title) => {
  it("announces one loading status and hides every bone", async () => {
    const { container } = render(await Loading());
    const main = screen.getByRole("main");
    const status = within(main).getByRole("status", { name: s.errors.loading });
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(status.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    expect(status.querySelectorAll("[data-slot=skeleton]").length).toBeGreaterThan(2);
    // Nothing to tab to while loading: no route params, so no live links.
    expect(container.querySelector("a, button, input, [tabindex]")).toBeNull();
  });

  it(title ? "keeps the real title as the h1" : "has no made-up title", async () => {
    render(await Loading());
    if (title) expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
    else expect(screen.queryByRole("heading")).toBeNull();
  });
});
