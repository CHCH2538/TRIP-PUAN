// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SidePaymentChoices } from "@/server/data/side-payment-views";

class NotFound extends Error {}
class Redirect extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/server/auth/session", () => ({ requireActor: vi.fn(async () => ({ userId: "U1", name: "กาย" })) }));
vi.mock("@/server/data", () => ({ getDataContext: async () => ({}) }));
const getSidePaymentChoicesFor = vi.fn(async (): Promise<SidePaymentChoices | null> => null);
vi.mock("@/server/data/side-payment-views", () => ({ getSidePaymentChoicesFor: () => getSidePaymentChoicesFor() }));
vi.mock("./actions", () => ({ createSidePaymentAction: vi.fn() }));

const { default: SidePaymentsPage } = await import("./page");

const props = (query: Record<string, string | string[]> = {}) =>
  ({ params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve(query) }) as PageProps<"/trips/[tripId]/side-payments">;
const choices = (): SidePaymentChoices => ({
  groups: [
    {
      payee: { memberId: "m3", displayName: "บอม" },
      alsoOwesMeSatang: 0,
      bills: [{ sideExpenseId: "s1", title: "แท็กซี่", spentOn: "2027-01-02", shareCount: 3, satang: 30_000, paymentId: null }],
    },
  ],
  awaitingMe: [],
  canPay: true,
  settlementStarted: false,
  unpaidCount: 1,
  unpaidSatang: 30_000,
});
const hrefs = () => [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));

beforeAll(() => {
  // Radix reads sizes with ResizeObserver, which jsdom lacks.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);

describe("Side payments page: its back link (SUC-102, ?from=pay)", () => {
  it("goes back to the Trip home by default", async () => {
    getSidePaymentChoicesFor.mockResolvedValue(choices());
    render(await SidePaymentsPage(props()));
    expect(hrefs()).toEqual(["/trips/t1"]);
  });

  it("goes back to the pay screen when it was opened from there", async () => {
    getSidePaymentChoicesFor.mockResolvedValue(choices());
    render(await SidePaymentsPage(props({ from: "pay" })));
    expect(hrefs()).toEqual(["/trips/t1/pay"]);
  });

  it("follows only the word 'pay', never a link", async () => {
    getSidePaymentChoicesFor.mockResolvedValue(choices());
    for (const from of ["https://evil.example", "//evil.example", "/trips/t1/pay", ["pay", "x"]]) {
      cleanup();
      render(await SidePaymentsPage(props({ from })));
      expect(hrefs()).toEqual(["/trips/t1"]);
    }
  });

  it("passes a payee that is one of the groups on to the choose screen, and ignores any other", async () => {
    const two = choices();
    two.groups.push({ ...two.groups[0]!, payee: { memberId: "m4", displayName: "ต้น" } });
    getSidePaymentChoicesFor.mockResolvedValue(two);
    const ticked = () => [...document.querySelectorAll('input[type="hidden"][name="sideExpenseId"]')].length;
    render(await SidePaymentsPage(props({ payee: "m4" })));
    expect(ticked()).toBe(1);
    for (const payee of ["m9", ["m4", "m3"], ""]) {
      cleanup();
      render(await SidePaymentsPage(props({ payee })));
      expect(ticked()).toBe(0);
    }
  });

  it("is still not found for anyone who is not a Member", async () => {
    getSidePaymentChoicesFor.mockResolvedValue(null);
    await expect(SidePaymentsPage(props({ from: "pay" }))).rejects.toBeInstanceOf(NotFound);
  });
});
