// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getStrings } from "@/strings";
import { BalanceBreakdown } from "../balance/[memberId]/_components/balance-breakdown";
import { breakdownProps, SUMMARY_ROWS } from "../balance/[memberId]/_components/balance-fixtures";
import { BalanceSummary } from "../members/_components/balance-summary";
import { SpendingScreen } from "../side-expenses/_components/spending-screen";
import type { SideExpenseRowData } from "../side-expenses/_components/types";
import { homeProps } from "./home-fixtures";
import { TripHome } from "./trip-home";
import type { TripHomeProps } from "./types";

/** SUC-113: the screens of a no-pool Trip never speak of the pool. */

vi.mock("@/strings/keep-together", async (original) => ({
  ...(await original<typeof import("@/strings/keep-together")>()),
  keepCatalogueTogether: <T,>(catalogue: T) => catalogue,
}));
afterEach(cleanup);

const np = getStrings().noPool;
const POOL_WORDS = /กองกลาง|รอบเก็บเงิน|สลิป|คนถือเงิน|จ่ายแยก/;
const SPENDING = "/trips/t1/side-expenses";
const bill: SideExpenseRowData = {
  sideExpenseId: "s1",
  title: "ข้าวเย็น",
  satang: 40_000,
  spentOn: "2027-04-04",
  category: { categoryId: "food", name: "อาหาร" },
  paidBy: { memberId: "m0", displayName: "ต้น" },
  shareCount: 4,
  forViewer: { role: "none" },
  isEdited: false,
  href: `${SPENDING}/s1`,
};

const renderHome = (noPool: Partial<NonNullable<TripHomeProps["noPool"]>>, extra: Partial<TripHomeProps> = {}) =>
  render(
    <TripHome
      {...homeProps({
        phaseInfo: { phase: "trip", day: 2, days: 5 },
        collections: [],
        moneyHolderName: "",
        noPool: { spending: { totalSatang: 40_000, budget: null }, bills: [bill], spendingHref: SPENDING, ...noPool },
        ...extra,
      })}
    />,
  );
const viewer = (isCreator: boolean) => ({ ...homeProps().viewer, isCreator });

describe("Trip home on a no-pool Trip", () => {
  it("shows the latest bills and รายจ่าย in the tab bar, and no word of the pool", () => {
    const { container } = renderHome({}, { balance: { satang: -10_000, hasShares: true } });
    expect(screen.getByRole("heading", { name: np.home.recent })).toBeTruthy();
    expect(screen.getByRole("link", { name: /ข้าวเย็น/ }).getAttribute("href")).toBe(`${SPENDING}/s1`);
    expect(screen.getByRole("link", { name: np.spending.tab }).getAttribute("href")).toBe(SPENDING);
    expect(screen.getByText(np.balance.rowSub)).toBeTruthy();
    expect(container.textContent).not.toMatch(POOL_WORDS);
  });

  it("another Member's treat names them, and the word stays outside the part that is cut short", () => {
    renderHome({ bills: [{ ...bill, isTreat: true }] });
    const row = screen.getByRole("link", { name: /ข้าวเย็น/ });
    expect(row.textContent).toContain("ต้นเลี้ยง");
    expect(within(row).getByText("เลี้ยง").className).toContain("shrink-0");
  });

  it("a split budget lists each Member's part and what is left of it", () => {
    const part = (memberId: string, displayName: string, spentSatang: number, isViewer = false) => ({ member: { memberId, displayName, isViewer }, satang: 500_000, spentSatang });
    renderHome({
      spending: {
        totalSatang: 700_000,
        budget: { type: "split", satang: 1_000_000, spentSatang: 700_000, personalSatang: 0, members: [part("m0", "ต้น", 120_000, true), part("m1", "แพร", 580_000)] },
      },
    });
    const section = screen.getByRole("heading", { name: getStrings().tripMoney.budget.perPerson }).closest("section")!;
    const [ton, prae] = within(section).getAllByRole("listitem");
    expect(ton!.textContent).toContain("เหลือ ฿3,800");
    expect(within(ton!).getByRole("progressbar").getAttribute("aria-valuenow")).toBe("24");
    expect(prae!.textContent).toContain("เกินงบ ฿800");
  });

  it("with nothing logged, says so; only the Trip creator is offered to invite", () => {
    const empty = { spending: { totalSatang: 0, budget: null }, bills: [] };
    renderHome(empty, { viewer: viewer(true) });
    expect(screen.getByRole("heading", { name: np.spending.empty })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ชวนเพื่อน" }).getAttribute("href")).toBe("/trips/t1/invite");
    cleanup();
    renderHome(empty, { viewer: viewer(false) });
    expect(screen.queryByRole("link", { name: "ชวนเพื่อน" })).toBeNull();
  });

  it("with only hidden bills it does not claim nothing was logged", () => {
    renderHome({ spending: { totalSatang: 77_700, budget: null }, bills: [] });
    expect(screen.queryByRole("heading", { name: np.spending.empty })).toBeNull();
    expect(document.body.textContent).toContain("฿777");
  });

  it("Closed: the spending stands where the pool's figures were", () => {
    const { container } = renderHome({}, { phaseInfo: { phase: "closed", closedOn: "2027-04-10" } });
    expect(screen.getByRole("link", { name: new RegExp(np.home.seeSpending) }).getAttribute("href")).toBe(SPENDING);
    expect(container.textContent).not.toMatch(POOL_WORDS);
  });

  it("a pool Trip keeps its กองกลาง tab", () => {
    render(<TripHome {...homeProps()} />);
    expect(screen.getByRole("link", { name: "กองกลาง" }).getAttribute("href")).toBe("/trips/t1/pool-log");
    expect(screen.queryByRole("link", { name: np.spending.tab })).toBeNull();
  });
});

describe("the รายจ่าย tab", () => {
  it("each day adds up the rows under it, so someone else's hidden bill is in no day", () => {
    const row = (id: string, satang: number, spentOn: string) => ({ ...bill, sideExpenseId: id, satang, spentOn });
    render(
      <SpendingScreen
        rows={[row("a", 40_000, "2027-04-04"), row("b", 25_000, "2027-04-04"), row("c", 10_000, "2027-04-03")]}
        hiddenBills={[{ satang: 77_700, owner: null }]}
        spending={{ totalSatang: 152_700, budget: null, charts: { categories: [], days: [], beforeTripSatang: 0, personalSatang: 77_700 } }}
        view="bills"
        today="2027-04-04"
        basePath={SPENDING}
        backHref="/trips/t1"
      />,
    );
    const days = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(days).toEqual(["4 เม.ย. ฿650", "3 เม.ย. ฿100", np.spending.personal]);
  });
});

describe("Balances on a no-pool Trip", () => {
  it("the Members' list has its own help line and no Pool wallet line", () => {
    const { container } = render(<BalanceSummary rows={SUMMARY_ROWS} poolSatang={0} shortfallSatang={0} isNoPool />);
    // textContent, not getByText: that one turns the no-break space before ฿0 into a plain one.
    expect(container.textContent).toContain(np.balance.help);
    expect(container.textContent).not.toMatch(/กองกลาง/);
  });

  it("an empty breakdown points at รายจ่าย", () => {
    const { container } = render(
      <BalanceBreakdown
        {...breakdownProps({ items: [], balanceSatang: 0, isNoPool: true, hrefs: { back: "/trips/t1", poolLog: SPENDING } })}
      />,
    );
    expect(screen.getByText(np.balance.empty)).toBeTruthy();
    expect(container.textContent).not.toMatch(/กองกลาง/);
  });
});
